<script setup lang="ts">
/**
 * Home module: your plans, in framed tabs — "Places to visit" (places you're
 * planning to go to, with how many nearby articles need a photo) and "Near me
 * now" (articles you added around you). Each tab ends with a way to add more.
 * A row opens its article in the Visual Editor, on the suggestion for what it
 * needs ("Add an image", or else "Add more information"), like Suggested edits.
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CdxButton, CdxIcon, CdxTab, CdxTabs, CdxThumbnail } from '@wikimedia/codex'
import {
  cdxIconArticle,
  cdxIconCalendar,
  cdxIconCamera,
  cdxIconMapPin,
  cdxIconNext,
} from '@wikimedia/codex-icons'

import { preservedQueryFromLocationQuery } from '@/appearance'
import { VISUAL_EDITOR_TEMPLATE_PATH } from '@/composables/webTemplatePaths'
import { useWikiPrototypeNavigation } from '@/composables/useWikiPrototypeNavigation'
import {
  articlesNear,
  coordinatesOf,
  editorTask,
  formatDistance,
  NEED_LABEL,
  pageDetails,
  suggestionNeeds,
  type Need,
  type PageDetails,
} from './placesApi'
import { plans, savedPlaces } from './placesStore'

const props = withDefaults(
  defineProps<{
    /** `large` (main Home column): rows with images. `small` (side column): text only. */
    size?: 'large' | 'small'
  }>(),
  { size: 'small' },
)

const EXPLORE = '/places/explore'
const route = useRoute()
const router = useRouter()
const go = (query: Record<string, string> = {}) =>
  router.push({ path: EXPLORE, query: { ...preservedQueryFromLocationQuery(route.query), ...query } })

const activeTab = ref<'trip' | 'near'>('trip')

/* Open the article in the editor, scrolled to the suggestion for its first need. */
const { navigateToWikiPrototype } = useWikiPrototypeNavigation()
function openInEditor(title: string, needs: readonly Need[] = []) {
  const task = editorTask(needs)
  navigateToWikiPrototype(VISUAL_EDITOR_TEMPLATE_PATH, title, task ? { task } : undefined)
}

/* ---- Places to visit ---- */
const counts = ref<Record<string, number | null>>({})
async function loadCounts() {
  for (const p of savedPlaces.value) {
    if (p.title in counts.value) continue
    counts.value[p.title] = null
    try {
      const pt = await coordinatesOf(p.title)
      counts.value[p.title] = pt
        ? (await articlesNear(pt, 10)).filter((a) => a.needs.includes('photo')).length
        : 0
    } catch {
      counts.value[p.title] = 0
    }
  }
}
watch(() => savedPlaces.value.length, loadCounts, { immediate: true })

/* Each place's own image and needs, for the row's image and where the editor opens. */
const details = ref<Record<string, PageDetails | undefined>>({})
async function loadDetails() {
  const missing = savedPlaces.value.map((p) => p.title).filter((t) => !(t in details.value))
  if (!missing.length) return
  try {
    const found = await pageDetails(missing)
    for (const t of missing) details.value[t] = found[t]
  } catch {
    /* rows still work: no image, and the editor opens without a suggestion */
  }
}
watch(() => savedPlaces.value.length, loadDetails, { immediate: true })

/* Citations and fixes for each place, so the editor can open on those too. */
const placeSuggestionNeeds = ref<Record<string, Need[]>>({})
watch(
  () => savedPlaces.value.map((p) => p.title),
  (titles) => {
    for (const t of titles) {
      if (t in placeSuggestionNeeds.value) continue
      placeSuggestionNeeds.value[t] = []
      suggestionNeeds(t)
        .then((needs) => (placeSuggestionNeeds.value[t] = needs))
        .catch(() => {})
    }
  },
  { immediate: true },
)
const placeNeeds = (title: string): Need[] => [
  ...(details.value[title]?.needs ?? []),
  ...(placeSuggestionNeeds.value[title] ?? []),
]

/* ---- Near me now ---- */
const nearPlan = computed(() => plans.value.near ?? [])
</script>

<template>
  <div
    class="places-module"
    :class="`places-module--${size}`"
  >
    <CdxTabs
      v-model:active="activeTab"
      framed
    >
      <CdxTab
        name="trip"
        label="Places to visit"
      >
        <ul
          v-if="savedPlaces.length"
          class="places-module__list"
        >
          <li
            v-for="p in savedPlaces"
            :key="p.title"
          >
            <button
              class="places-module__row"
              @click="openInEditor(p.title, placeNeeds(p.title))"
            >
              <CdxThumbnail
                v-if="size === 'large'"
                :thumbnail="details[p.title]?.thumbnail ? { url: details[p.title]!.thumbnail! } : null"
                :placeholder-icon="cdxIconMapPin"
                class="places-module__thumb"
              />
              <span class="places-module__name">
                <strong>{{ p.title }}</strong>
              </span>
              <span class="places-module__count">
                <CdxIcon
                  :icon="cdxIconCamera"
                  size="small"
                />
                <small>{{ counts[p.title] ?? '…' }} need a photo</small>
              </span>
              <CdxIcon
                :icon="cdxIconNext"
                size="small"
              />
            </button>
          </li>
        </ul>
        <div
          v-else
          class="places-module__empty"
        >
          <p class="places-module__empty-title">
            No places included in your plans yet.
          </p>
          <p>
            Search for a place you plan to visit and add it to your plan, so you can improve its
            article while you are there.
          </p>
        </div>
        <div class="places-module__footer">
          <CdxButton
            action="progressive"
            weight="quiet"
            @click="go()"
          >
            <CdxIcon :icon="cdxIconCalendar" /> Add a place to my plans
          </CdxButton>
        </div>
      </CdxTab>

      <CdxTab
        name="near"
        label="Near me now"
      >
        <ul
          v-if="nearPlan.length"
          class="places-module__list"
        >
          <li
            v-for="a in nearPlan"
            :key="a.title"
          >
            <button
              class="places-module__row"
              @click="openInEditor(a.title, a.needs)"
            >
              <CdxThumbnail
                v-if="size === 'large'"
                :thumbnail="a.thumbnail ? { url: a.thumbnail } : null"
                :placeholder-icon="cdxIconCamera"
                class="places-module__thumb"
              />
              <span class="places-module__name">
                <strong>{{ a.title }}</strong>
                <small v-if="a.distance !== undefined">{{ formatDistance(a.distance) }}</small>
              </span>
              <span class="places-module__count">
                <CdxIcon
                  :icon="a.needs.includes('photo') ? cdxIconCamera : cdxIconArticle"
                  size="small"
                />
                <small>{{ a.needs[0] ? NEED_LABEL[a.needs[0]] : '' }}</small>
              </span>
              <CdxIcon
                :icon="cdxIconNext"
                size="small"
              />
            </button>
          </li>
        </ul>
        <div
          v-else
          class="places-module__empty"
        >
          <p class="places-module__empty-title">
            No places near you in your plans yet.
          </p>
          <p>
            Find articles about places near you that need a photo or more information, and add
            them to your plan.
          </p>
        </div>
        <div class="places-module__footer">
          <CdxButton
            action="progressive"
            weight="quiet"
            @click="go({ mode: 'near' })"
          >
            <CdxIcon :icon="cdxIconMapPin" /> What's near me?
          </CdxButton>
        </div>
      </CdxTab>
    </CdxTabs>
  </div>
</template>

<style scoped>
.places-module {
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
  background: var(--background-color-base);
  overflow: hidden;
}
/* CODEX+ CdxTabs: no full-width option. Framed tabs as equal halves, as in the design. */
.places-module :deep(.cdx-tabs__list) {
  flex: 1 1 auto;
}
.places-module :deep(.cdx-tabs__list__item) {
  flex: 1 1 0;
  max-width: none;
  justify-content: center;
}
.places-module__list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.places-module__list li {
  margin: 0;
}
.places-module__row {
  display: flex;
  align-items: center;
  gap: var(--spacing-75);
  width: 100%;
  min-height: var(--min-size-interactive-touch);
  padding: var(--spacing-75) var(--spacing-100);
  border: 0;
  border-bottom: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  background: none;
  color: var(--color-base);
  font: inherit;
  text-align: start;
  cursor: var(--cursor-base--hover);
}
.places-module__row:hover {
  background-color: var(--background-color-interactive-subtle--hover);
}
.places-module__thumb {
  flex-shrink: 0;
}
.places-module__name {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.places-module__name small,
.places-module__count {
  color: var(--color-subtle);
}
.places-module__count {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-25);
  white-space: nowrap;
}
.places-module__empty {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--spacing-25);
  min-height: 128px;
  padding: var(--spacing-100);
  border-bottom: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  color: var(--color-placeholder);
  text-align: center;
}
.places-module__empty p {
  margin: 0;
}
.places-module__empty-title {
  font-weight: var(--font-weight-bold);
}
.places-module__footer {
  display: flex;
  justify-content: center;
  padding: var(--spacing-50);
}
</style>
