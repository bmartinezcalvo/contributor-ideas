<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CdxButton,
  CdxLookup,
  CdxMessage,
  CdxTab,
  CdxTabs,
  CdxToggleButtonGroup,
} from '@wikimedia/codex'
import { cdxIconCalendar, cdxIconMapPin } from '@wikimedia/codex-icons'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import { useDragReorder } from '@/composables/useDragReorder'
import { globalSkin } from '@/theme'
import {
  articlesNear,
  DEMO_POINT,
  pageDetails,
  searchPlaces,
  suggestionNeeds,
  type NearbyArticle,
  type Need,
  type PageDetails,
  type Point,
} from '../placesApi'
import {
  plans,
  removePlace,
  reorderPlaces,
  reorderPlan,
  savedPlaces,
  savePlace,
  togglePlanItem,
  type PlanItem,
} from '../placesStore'
import PlaceItem from './PlaceItem.vue'

const isMobile = computed(() => globalSkin.value === 'mobile')
const route = useRoute()
const router = useRouter()

type Mode = 'near' | 'trip'
const mode = ref<Mode>(route.query.mode === 'near' ? 'near' : 'trip')
/* Keep the mode in the URL, so the Home module's links land on the right one. */
watch(mode, (m) => {
  void router.replace({ query: { ...route.query, mode: m === 'near' ? 'near' : undefined } })
})
watch(
  () => route.query.mode,
  (m) => (mode.value = m === 'near' ? 'near' : 'trip'),
)

/* ---- Near me now: results around you ---- */
const results = ref<NearbyArticle[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const centreLabel = ref('')
let controller: AbortController | null = null

async function loadAround(point: Point, label: string, radius: number) {
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = null
  centreLabel.value = label
  try {
    results.value = await articlesNear(point, radius, controller.signal)
  } catch (e: any) {
    if (e?.name !== 'AbortError') error.value = 'Something went wrong loading places. Try again.'
  } finally {
    loading.value = false
  }
}

const RADII = [1, 3, 5, 10]
const radius = ref(5)
const here = ref<Point | null>(null)
const hereLabel = ref('you')
const locating = ref(false)
const locationDenied = ref(false)

function useMyLocation() {
  if (!navigator.geolocation) {
    locationDenied.value = true
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      locating.value = false
      locationDenied.value = false
      here.value = { lat: pos.coords.latitude, lon: pos.coords.longitude }
      hereLabel.value = 'you'
    },
    () => {
      locating.value = false
      locationDenied.value = true
    },
    { enableHighAccuracy: false, timeout: 10000 },
  )
}
function useDemoLocation() {
  here.value = { lat: DEMO_POINT.lat, lon: DEMO_POINT.lon }
  hereLabel.value = DEMO_POINT.label
  locationDenied.value = false
}
watch([here, radius, mode], () => {
  if (mode.value === 'near' && here.value) loadAround(here.value, hereLabel.value, radius.value)
})

/* "Near me now" asks for your location as soon as you open it (the browser
 * asks for permission the first time). */
watch(
  mode,
  (m) => {
    if (m === 'near' && !here.value && !locating.value && !locationDenied.value) useMyLocation()
  },
  { immediate: true },
)

/* ---- What each nearby article needs ----
 * Photo and information come with the results. Citations and fixes come from
 * the editor's own checks on each article, a few at a time, nearest first.
 */
const suggestionNeedsByTitle = ref<Record<string, Need[]>>({})
const checking = ref(0)
let checkController: AbortController | null = null

async function checkSuggestions(articles: NearbyArticle[]) {
  checkController?.abort()
  checkController = new AbortController()
  const signal = checkController.signal
  const queue = articles.filter((a) => !(a.title in suggestionNeedsByTitle.value))
  checking.value = queue.length
  const worker = async () => {
    while (queue.length && !signal.aborted) {
      const a = queue.shift()!
      try {
        const needs = await suggestionNeeds(a.title, signal)
        suggestionNeedsByTitle.value = { ...suggestionNeedsByTitle.value, [a.title]: needs }
      } catch {
        /* this one stays with its photo/information needs */
      }
      if (!signal.aborted) checking.value--
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
}
watch(results, (list) => void checkSuggestions(list))

/** Results with everything they need, and only those that need something. */
const needful = computed<NearbyArticle[]>(() =>
  results.value
    .map((a) => ({ ...a, needs: [...a.needs, ...(suggestionNeedsByTitle.value[a.title] ?? [])] }))
    .filter((a) => a.needs.length),
)

/* ---- Planning a visit: search a place and add it to your plan ---- */
const placeInput = ref('')
const selectedPlace = ref<string | null>(null)
const placeItems = ref<{ value: string; label: string; description?: string }[]>([])
let searchController: AbortController | null = null

async function onPlaceInput(q: string) {
  placeInput.value = q
  searchController?.abort()
  searchController = new AbortController()
  try {
    const found = await searchPlaces(q, searchController.signal)
    placeItems.value = found.map((p) => ({
      value: p.title,
      label: p.title,
      description: p.description,
    }))
  } catch {
    /* typing faster than the network */
  }
}

// Picking a place adds it to the plan and clears the search for the next one.
watch(selectedPlace, (title) => {
  if (!title) return
  savePlace({ title, kind: 'trip' })
  selectedPlace.value = null
  placeInput.value = ''
  placeItems.value = []
})

/* Each planned place's description, image and needs: looked up, never saved. */
const details = ref<Record<string, PageDetails>>({})
async function loadDetails() {
  const missing = savedPlaces.value.map((p) => p.title).filter((t) => !(t in details.value))
  if (!missing.length) return
  try {
    details.value = { ...details.value, ...(await pageDetails(missing)) }
  } catch {
    /* rows still show the name */
  }
}
watch(() => savedPlaces.value.length, loadDetails, { immediate: true })

/* Citations and fixes for each planned place, from the editor's checks. */
const placeSuggestionNeeds = ref<Record<string, Need[]>>({})
watch(
  () => savedPlaces.value.map((p) => p.title),
  (titles) => {
    for (const t of titles) {
      if (t in placeSuggestionNeeds.value) continue
      placeSuggestionNeeds.value = { ...placeSuggestionNeeds.value, [t]: [] }
      suggestionNeeds(t)
        .then((needs) => (placeSuggestionNeeds.value = { ...placeSuggestionNeeds.value, [t]: needs }))
        .catch(() => {})
    }
  },
  { immediate: true },
)

/* ---- Your plan ----
 * Near me now: the articles you added, moved up out of the results.
 * Planning a visit: the places you're going to.
 * Either way, drag them into the order you'll visit them in.
 */
interface PlanEntry {
  item: PlanItem
}
const planEntries = computed<PlanEntry[]>(() =>
  mode.value === 'near'
    ? (plans.value.near ?? []).map((item) => ({ item }))
    : savedPlaces.value.map((p) => ({
        item: {
          title: p.title,
          ...details.value[p.title],
          needs: [
            ...(details.value[p.title]?.needs ?? []),
            ...(placeSuggestionNeeds.value[p.title] ?? []),
          ],
        },
      })),
)
const planTitles = computed(() => new Set(planEntries.value.map((e) => e.item.title)))

function addToNearPlan(a: PlanItem) {
  const { title, description, thumbnail, distance, needs } = a
  togglePlanItem('near', { title, description, thumbnail, distance, needs })
}
function removeFromPlan(title: string) {
  if (mode.value === 'near') togglePlanItem('near', { title, needs: [] })
  else removePlace(title)
}

/* useDragReorder works on lists of ids; this one list is the plan's titles. */
const planOrder = computed<Record<string, string[]>>({
  get: () => ({ plan: planEntries.value.map((e) => e.item.title) }),
  set: (lists) => (mode.value === 'near' ? reorderPlan('near', lists.plan) : reorderPlaces(lists.plan)),
})
const { draggingId, startDrag, onItemKeydown } = useDragReorder('places-plan', planOrder)

/* ---- Filters (over results not already in the plan) ---- */
type Filter = 'all' | Need
const filter = ref<Filter>('all')
const unplanned = computed(() => needful.value.filter((r) => !planTitles.value.has(r.title)))
const count = (f: Filter) =>
  f === 'all' ? unplanned.value.length : unplanned.value.filter((r) => r.needs.includes(f)).length
const filtered = computed(() =>
  filter.value === 'all'
    ? unplanned.value
    : unplanned.value.filter((r) => r.needs.includes(filter.value as Need)),
)
const shown = ref(20)
watch(results, () => {
  shown.value = 20
  filter.value = 'all'
})
</script>

<template>
  <ChromeWrapper :last-edited-notice="false">
    <SpecialPageWrapper
      title="Places that need you"
      class="places"
      :data-skin="isMobile ? 'mobile' : 'desktop'"
    >
      <p class="places__intro">
        Many Wikipedia articles about places are missing a photo or have very little information. If
        you're nearby, you can visit, take photos and learn more.
      </p>

      <CdxToggleButtonGroup
        v-model="mode"
        class="places__mode"
        :buttons="[
          { value: 'trip', label: 'Planning a visit', icon: cdxIconCalendar },
          { value: 'near', label: 'Near me now', icon: cdxIconMapPin },
        ]"
      />

      <!-- Near me now: only how far you can go (your location is asked for on opening) -->
      <template v-if="mode === 'near'">
        <div class="places__radius">
          <span>How far can you go?</span>
          <CdxToggleButtonGroup
            v-model="radius"
            :buttons="RADII.map((r) => ({ value: r, label: `${r} km` }))"
          />
        </div>
        <p
          v-if="locating"
          class="places__status"
        >
          Finding your location…
        </p>
        <CdxMessage
          v-else-if="locationDenied && !here"
          type="warning"
          class="places__msg"
        >
          We couldn't get your location.
          <a
            href="#"
            @click.prevent="useDemoLocation"
          >Try {{ DEMO_POINT.label }} instead</a>.
        </CdxMessage>
      </template>

      <!-- Planning a visit: only the search, to add places to the plan -->
      <CdxLookup
        v-if="mode === 'trip'"
        v-model:selected="selectedPlace"
        v-model:input-value="placeInput"
        class="places__search"
        :menu-items="placeItems"
        placeholder="City, neighbourhood or town"
        aria-label="Add a place to your plan"
        :start-icon="cdxIconMapPin"
        @input="onPlaceInput"
      >
        <template #no-results>
          No places found.
        </template>
      </CdxLookup>

      <!-- Your plan, in the order you'll visit -->
      <section
        v-if="planEntries.length"
        class="places__plan"
        aria-labelledby="places-plan-title"
      >
        <h2
          id="places-plan-title"
          class="places__plan-title"
        >
          <strong>Your plan:</strong> {{ planEntries.length }}
          {{ planEntries.length === 1 ? 'place' : 'places' }} to visit
        </h2>
        <p class="places__plan-desc">
          Visit these places and include what is missing there.
        </p>
        <ul
          class="places__list"
          data-drag-group="places-plan"
          data-drag-list="plan"
        >
          <li
            v-for="entry in planEntries"
            :key="entry.item.title"
            class="drag-reorder-item"
            :class="{ 'places__item--dragging': draggingId === entry.item.title }"
            :data-drag-item="entry.item.title"
            tabindex="0"
            aria-roledescription="movable place"
            @pointerdown="startDrag(entry.item.title, $event)"
            @keydown="onItemKeydown(entry.item.title, $event)"
          >
            <PlaceItem
              :place="entry.item"
              in-plan
              planned
              @toggle="removeFromPlan(entry.item.title)"
            />
          </li>
        </ul>
      </section>
      <p
        v-else-if="mode === 'trip'"
        class="places__status"
      >
        Search for a place you plan to visit and add it to your plan, so you can improve its article
        while you are there.
      </p>

      <!-- Near me now: results -->
      <template v-if="mode === 'near'">
        <CdxMessage
          v-if="error"
          type="error"
          class="places__msg"
        >
          {{ error }}
        </CdxMessage>
        <p
          v-if="loading"
          class="places__status"
        >
          Looking for places…
        </p>

        <template v-else-if="centreLabel && !error">
          <p class="places__status">
            {{ needful.length }} articles within {{ radius }} km need your help
            <span v-if="checking > 0"> · Checking articles for suggestions…</span>
          </p>
          <CdxTabs
            v-if="needful.length"
            v-model:active="filter"
            class="places__tabs"
            :framed="false"
          >
            <CdxTab
              name="all"
              :label="`All (${count('all')})`"
            />
            <CdxTab
              name="photo"
              :label="`Need a photo (${count('photo')})`"
            />
            <CdxTab
              name="info"
              :label="`Need more information (${count('info')})`"
            />
            <CdxTab
              name="citations"
              :label="`Need some citations (${count('citations')})`"
            />
            <CdxTab
              name="fixes"
              :label="`Need some fixes (${count('fixes')})`"
            />
          </CdxTabs>

          <ul class="places__list">
            <li
              v-for="a in filtered.slice(0, shown)"
              :key="a.title"
            >
              <PlaceItem
                :place="a"
                :in-plan="false"
                :preferred-need="filter === 'all' ? undefined : filter"
                @toggle="addToNearPlan(a)"
              />
            </li>
          </ul>
          <CdxButton
            v-if="filtered.length > shown"
            class="places__more"
            @click="shown += 20"
          >
            Show more
          </CdxButton>
        </template>
      </template>
    </SpecialPageWrapper>
  </ChromeWrapper>
</template>

<style scoped>
.places[data-skin='desktop'] {
  max-width: calc(860px + 2 * var(--spacing-150));
}
.places[data-skin='mobile'] {
  padding-inline: var(--spacing-100);
}
.places__intro {
  margin-top: 0;
}
.places__mode {
  margin-bottom: var(--spacing-100);
}
.places__msg {
  margin: var(--spacing-75) 0;
}
.places__radius {
  margin-bottom: var(--spacing-100);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-75);
}
.places__search {
  width: 100%;
}
.places__status {
  color: var(--color-subtle);
}
.places__tabs :deep(.cdx-tabs__content) {
  display: none;
}
.places__list {
  container: places-list / inline-size;
  list-style: none;
  margin: var(--spacing-75) 0 0;
  padding: 0;
}
.places__list > li {
  margin: 0;
}
.places__list > li:focus-visible {
  outline: var(--border-width-thick) var(--border-style-base) var(--border-color-progressive);
  outline-offset: calc(-1 * var(--border-width-thick));
}
.places__plan {
  margin: var(--spacing-150) 0;
}
/* Codex body text: the plan reads as a part of the page, not a new section heading. */
.places__plan-title {
  margin: 0;
  padding: 0;
  border: 0;
  font-family: var(--font-family-base);
  font-size: var(--font-size-medium);
  font-weight: var(--font-weight-normal);
  line-height: var(--line-height-medium);
  color: var(--color-base);
}
.places__plan-desc {
  margin: var(--spacing-25) 0 0;
}
/* The place being moved: lifted, so it reads as picked up. */
.places__item--dragging {
  position: relative;
  z-index: 1;
  box-shadow: var(--box-shadow-large);
}
.places__more {
  margin-top: var(--spacing-100);
}
</style>
