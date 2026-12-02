<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  CdxButton,
  CdxIcon,
  CdxInfoChip,
  CdxLookup,
  CdxMessage,
  CdxSelect,
  CdxTab,
  CdxTabs,
  CdxThumbnail,
  CdxToggleButtonGroup,
} from '@wikimedia/codex'
import {
  cdxIconArticle,
  cdxIconBookmark,
  cdxIconBookmarkOutline,
  cdxIconCalendar,
  cdxIconCamera,
  cdxIconMapPin,
} from '@wikimedia/codex-icons'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import { globalSkin } from '@/theme'
import {
  articlesNear,
  coordinatesOf,
  DEMO_POINT,
  formatDistance,
  searchPlaces,
  type NearbyArticle,
  type Need,
  type Point,
} from '../placesApi'
import { KIND_LABEL, removePlace, savedPlaces, savePlace, type SavedPlace } from '../placesStore'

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

/* ---- Filters ---- */
type Filter = 'all' | Need
const filter = ref<Filter>('all')
const count = (f: Filter) =>
  f === 'all' ? results.value.length : results.value.filter((r) => r.needs.includes(f)).length
const filtered = computed(() =>
  filter.value === 'all'
    ? results.value
    : results.value.filter((r) => r.needs.includes(filter.value as Need)),
)
const shown = ref(20)
watch(results, () => {
  shown.value = 20
  filter.value = 'all'
})

/* ---- Today's route ---- */
const routeTitles = ref<string[]>([])
const toggleRoute = (t: string) =>
  (routeTitles.value = routeTitles.value.includes(t)
    ? routeTitles.value.filter((x) => x !== t)
    : [...routeTitles.value, t])

const articleUrl = (t: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`
const uploadUrl = (t: string) =>
  `https://commons.wikimedia.org/wiki/Special:UploadWizard?description=${encodeURIComponent(t)}`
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

      <!-- Today's route -->
      <CdxMessage
        v-if="routeTitles.length"
        type="notice"
        :icon="cdxIconMapPin"
        class="places__route"
      >
        <strong>Your plan:</strong> {{ routeTitles.length }}
        {{ routeTitles.length === 1 ? 'place' : 'places' }} to visit. Take photos and notes, then
        come back to add them.
      </CdxMessage>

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
            class="place"
          >
            <CdxThumbnail
              :thumbnail="a.thumbnail ? { url: a.thumbnail } : null"
              :placeholder-icon="cdxIconCamera"
              class="place__thumb"
            />
            <div class="place__body">
              <a
                :href="articleUrl(a.title)"
                target="_blank"
                rel="noopener"
                class="place__title"
              >{{
                a.title
              }}</a>
              <small
                v-if="a.description"
                class="place__desc"
              >{{ a.description }}</small>
              <div class="place__meta">
                <small class="place__dist">{{ formatDistance(a.distance) }}</small>
                <CdxInfoChip
                  v-if="a.needs.includes('photo')"
                  :icon="cdxIconCamera"
                >
                  Needs a photo
                </CdxInfoChip>
                <CdxInfoChip
                  v-if="a.needs.includes('info')"
                  :icon="cdxIconArticle"
                >
                  Needs more information
                </CdxInfoChip>
              </div>
              <div class="place__actions">
                <CdxButton
                  size="small"
                  @click="toggleRoute(a.title)"
                >
                  <CdxIcon
                    :icon="routeTitles.includes(a.title) ? cdxIconBookmark : cdxIconBookmarkOutline"
                  />
                  {{ routeTitles.includes(a.title) ? 'In your plan' : 'Add to my plan' }}
                </CdxButton>
                <a
                  v-if="a.needs.includes('photo')"
                  class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--size-small cdx-button--weight-quiet cdx-button--action-progressive"
                  :href="uploadUrl(a.title)"
                  target="_blank"
                  rel="noopener"
                >
                  <CdxIcon :icon="cdxIconCamera" /> I have a photo
                </a>
              </div>
            </div>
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
.places__msg,
.places__route {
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
  list-style: none;
  margin: var(--spacing-75) 0 0;
  padding: 0;
}
.place {
  display: flex;
  gap: var(--spacing-75);
  margin: 0;
  padding: var(--spacing-75) 0;
  border-bottom: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
}
.place__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--spacing-25);
}
.place__title {
  font-weight: var(--font-weight-bold);
}
.place__desc,
.place__dist {
  color: var(--color-subtle);
}
.place__meta,
.place__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-50);
}
.place__actions {
  margin-top: var(--spacing-25);
}
.places__more {
  margin-top: var(--spacing-100);
}
</style>
