<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  CdxButton,
  CdxIcon,
  CdxLookup,
  CdxMessage,
  CdxSelect,
  CdxTab,
  CdxTabs,
  CdxToggleButtonGroup,
} from '@wikimedia/codex'
import {
  cdxIconBookmark,
  cdxIconBookmarkOutline,
  cdxIconCalendar,
  cdxIconMapPin,
} from '@wikimedia/codex-icons'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import DragHandle from '@/components/DragHandle.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import { useDragReorder } from '@/composables/useDragReorder'
import { globalSkin } from '@/theme'
import {
  articlesNear,
  coordinatesOf,
  DEMO_POINT,
  searchPlaces,
  type NearbyArticle,
  type Need,
  type Point,
} from '../placesApi'
import {
  KIND_LABEL,
  plans,
  removePlace,
  reorderPlan,
  savedPlaces,
  savePlace,
  togglePlanItem,
  type PlanItem,
  type SavedPlace,
} from '../placesStore'
import PlaceItem from './PlaceItem.vue'

const isMobile = computed(() => globalSkin.value === 'mobile')
const route = useRoute()

type Mode = 'near' | 'trip'
const mode = ref<Mode>(route.query.mode === 'near' ? 'near' : 'trip')

/* ---- Results ---- */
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

/* ---- I'm here now ---- */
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
watch([here, radius], () => {
  if (mode.value === 'near' && here.value) loadAround(here.value, hereLabel.value, radius.value)
})

/* ---- I'm going somewhere ---- */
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

async function openPlace(title: string) {
  selectedPlace.value = title
  placeInput.value = title
  const point = await coordinatesOf(title)
  if (!point) {
    error.value = `We couldn't find where ${title} is.`
    results.value = []
    return
  }
  loadAround(point, title, 10)
}
watch(selectedPlace, (t) => {
  if (t && mode.value === 'trip') openPlace(t)
})

const saveKind = ref<SavedPlace['kind']>('trip')
const kindItems = (Object.keys(KIND_LABEL) as SavedPlace['kind'][]).map((k) => ({
  value: k,
  label: KIND_LABEL[k],
}))
const isSaved = computed(() => savedPlaces.value.some((p) => p.title === selectedPlace.value))

watch(mode, (m) => {
  results.value = []
  error.value = null
  if (m === 'near' && here.value) loadAround(here.value, hereLabel.value, radius.value)
  if (m === 'trip' && selectedPlace.value) openPlace(selectedPlace.value)
})

onMounted(() => {
  if (typeof route.query.place === 'string') {
    mode.value = 'trip'
    openPlace(route.query.place)
  }
})

/* ---- Your plan ----
 * One plan for "Near me now", one per place you're planning a visit to.
 * Added places move up out of the results into the plan, where you can drag
 * them into the order you'll visit them in.
 */
const planKey = computed(() =>
  mode.value === 'near' ? 'near' : selectedPlace.value ? `trip:${selectedPlace.value}` : null,
)
const plan = computed<PlanItem[]>(() => (planKey.value ? (plans.value[planKey.value] ?? []) : []))
const planTitles = computed(() => new Set(plan.value.map((p) => p.title)))

function togglePlan(a: PlanItem) {
  if (!planKey.value) return
  const { title, description, thumbnail, distance, needs } = a
  togglePlanItem(planKey.value, { title, description, thumbnail, distance, needs })
}

/* useDragReorder works on lists of ids; this one list is the plan's titles. */
const planOrder = computed<Record<string, string[]>>({
  get: () => ({ plan: plan.value.map((p) => p.title) }),
  set: (lists) => planKey.value && reorderPlan(planKey.value, lists.plan),
})
const { draggingId, startDrag, onHandleKeydown } = useDragReorder('places-plan', planOrder)

/* ---- Filters (over results not already in the plan) ---- */
type Filter = 'all' | Need
const filter = ref<Filter>('all')
const unplanned = computed(() => results.value.filter((r) => !planTitles.value.has(r.title)))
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

      <!-- Where I am now -->
      <section
        v-if="mode === 'near'"
        class="places__panel"
      >
        <template v-if="!here">
          <p>Got a free afternoon? See what's around you that Wikipedia is missing.</p>
          <CdxButton
            action="progressive"
            weight="primary"
            :disabled="locating"
            @click="useMyLocation"
          >
            {{ locating ? 'Finding you…' : 'Use my location' }}
          </CdxButton>
          <CdxMessage
            v-if="locationDenied"
            type="warning"
            class="places__msg"
          >
            We couldn't get your location.
            <a
              href="#"
              @click.prevent="useDemoLocation"
            >Try {{ DEMO_POINT.label }} instead</a>.
          </CdxMessage>
          <p class="places__note">
            <small>Your location is only used to find articles. It isn't saved or shared with
              anyone.</small>
          </p>
        </template>
        <template v-else>
          <div class="places__radius">
            <span>How far can you go?</span>
            <CdxToggleButtonGroup
              v-model="radius"
              :buttons="RADII.map((r) => ({ value: r, label: `${r} km` }))"
            />
          </div>
        </template>
      </section>

      <!-- A place I'm going to -->
      <section
        v-else
        class="places__panel"
      >
        <div class="places__search">
          <CdxLookup
            v-model:selected="selectedPlace"
            v-model:input-value="placeInput"
            :menu-items="placeItems"
            placeholder="City, neighbourhood or town"
            aria-label="Search for a place"
            :start-icon="cdxIconMapPin"
            @input="onPlaceInput"
          >
            <template #no-results>
              No places found.
            </template>
          </CdxLookup>
        </div>

        <div
          v-if="selectedPlace"
          class="places__save"
        >
          <template v-if="!isSaved">
            <CdxSelect
              v-model:selected="saveKind"
              :menu-items="kindItems"
              aria-label="How this place relates to you"
            />
            <CdxButton @click="savePlace({ title: selectedPlace, kind: saveKind })">
              <CdxIcon :icon="cdxIconBookmarkOutline" /> Save to my places
            </CdxButton>
          </template>
          <small
            v-else
            class="places__saved-note"
          >
            <CdxIcon
              :icon="cdxIconBookmark"
              size="small"
            /> Saved. You'll see it on your Home.
          </small>
        </div>

        <div
          v-if="savedPlaces.length"
          class="places__mine"
        >
          <small class="places__label">My places</small>
          <div class="places__chips">
            <button
              v-for="p in savedPlaces"
              :key="p.title"
              class="places__chip"
              :class="{ 'places__chip--on': p.title === selectedPlace }"
              @click="selectedPlace = p.title"
            >
              {{ p.title }} <span class="places__chip-kind">· {{ KIND_LABEL[p.kind] }}</span>
            </button>
          </div>
          <a
            v-if="selectedPlace && isSaved"
            href="#"
            class="places__remove"
            @click.prevent="removePlace(selectedPlace)"
          >
            <small>Remove {{ selectedPlace }}</small>
          </a>
        </div>
        <p class="places__note">
          <small>We only save the name of the place, never dates or your location.</small>
        </p>
      </section>

      <!-- Your plan: added places, in the order you'll visit them -->
      <section
        v-if="plan.length"
        class="places__plan"
        aria-labelledby="places-plan-title"
      >
        <h2
          id="places-plan-title"
          class="places__plan-title"
        >
          <strong>Your plan:</strong> {{ plan.length }}
          {{ plan.length === 1 ? 'place' : 'places' }} to visit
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
            v-for="p in plan"
            :key="p.title"
            :data-drag-item="p.title"
            :class="{ 'places__item--dragging': draggingId === p.title }"
          >
            <PlaceItem
              :place="p"
              in-plan
              planned
              @toggle="togglePlan(p)"
            >
              <template
                v-if="plan.length > 1"
                #handle
              >
                <DragHandle
                  :id="p.title"
                  :label="`Move ${p.title}`"
                  @pointerdown="startDrag(p.title, $event)"
                  @keydown="onHandleKeydown(p.title, $event)"
                />
              </template>
            </PlaceItem>
          </li>
        </ul>
      </section>

      <!-- Results -->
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
          {{ results.length }} articles within {{ mode === 'near' ? radius : 10 }} km of
          {{ centreLabel }} need something.
        </p>
        <CdxTabs
          v-if="results.length"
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
            :label="`Needs a photo (${count('photo')})`"
          />
          <CdxTab
            name="info"
            :label="`Needs more information (${count('info')})`"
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
              @toggle="togglePlan(a)"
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
.places__panel {
  padding: var(--spacing-100);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
  margin-bottom: var(--spacing-100);
}
.places__panel > p:first-child {
  margin-top: 0;
}
.places__note {
  margin-bottom: 0;
  color: var(--color-subtle);
}
.places__msg {
  margin: var(--spacing-75) 0;
}
.places__radius {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-75);
}
.places__save {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-50);
  margin-top: var(--spacing-75);
}
.places__saved-note {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-25);
  color: var(--color-subtle);
}
.places__mine {
  margin-top: var(--spacing-100);
}
.places__label {
  display: block;
  margin-bottom: var(--spacing-25);
  color: var(--color-subtle);
}
.places__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-50);
}
.places__chip {
  min-height: var(--min-size-interactive-pointer);
  padding: 0 var(--spacing-75);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-base);
  border-radius: var(--border-radius-pill);
  background: var(--background-color-base);
  color: var(--color-base);
  font: inherit;
  cursor: pointer;
}
.places__chip--on {
  border-color: var(--border-color-progressive);
  background: var(--background-color-progressive-subtle);
}
.places__chip-kind {
  color: var(--color-subtle);
}
.places__remove {
  display: inline-block;
  margin-top: var(--spacing-50);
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
