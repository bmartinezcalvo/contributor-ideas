<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CdxButton } from '@wikimedia/codex'
import { cdxIconMapPin } from '@wikimedia/codex-icons'

import DragHandle from '@/components/DragHandle.vue'
import { useDragReorder } from '@/composables/useDragReorder'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import PlacesModule from './PlacesModule.vue'
import { useConfig } from '@/composables/useConfig'
import { globalSkin } from '@/theme'
import HomeActiveDiscussions from '../template-home/HomeActiveDiscussions.vue'
import HomeDailyReads from '../template-home/HomeDailyReads.vue'
import HomeImpact from '../template-home/HomeImpact.vue'
import HomeMentor from '../template-home/HomeMentor.vue'
import HomeModuleMenu from '../template-home/HomeModuleMenu.vue'
import HomePageHeader from '../template-home/HomePageHeader.vue'
import HomeReviewChanges from '../template-home/HomeReviewChanges.vue'
import HomeSectionFrame from '../template-home/HomeSectionFrame.vue'
import HomeSuggestedEdits from '../template-home/HomeSuggestedEdits.vue'
import {
  DAILY_READS_MENU,
  REVIEW_CHANGES_MENU,
  SUGGESTED_EDITS_MENU,
} from '../template-home/homeModuleMenus'
import { MENTOR_CONTENT } from '../template-home/mentorContent'
import { useHomeMentor } from '../template-home/useHomeMentor'

definePage({
  meta: {
    category: 'prototype',
    platform: 'web',
    icon: cdxIconMapPin,
  },
})

const { pageTitle, user } = useConfig()

/* Desktop: 60/40, main column then side column. Mobile: one column. */
const isSplit = computed(() => globalSkin.value === 'desktop')

/* Review changes and Active discussions are for experienced editors: Experienced editor and Real user. */
const showEditorModules = computed(() => user.value === 'experienced' || user.value === 'real')

const {
  isAssigned: isMentorAssigned,
  assign: assignMentor,
  optOut: optOutOfMentor,
} = useHomeMentor()
const mentorTitle = computed(() =>
  isMentorAssigned.value ? MENTOR_CONTENT.assigned.title : MENTOR_CONTENT.unassigned.title,
)
/* With a mentor: opt out. Without one: get one, as the module's own button does. */
const mentorMenu = computed(() => ({
  items: isMentorAssigned.value
    ? [{ value: 'opt-out', label: 'Opt out of mentorship' }]
    : [{ value: 'get-mentor', label: MENTOR_CONTENT.unassigned.action }],
  footer: { value: 'about', label: 'About mentors' },
}))

function onMentorMenuSelect(value: string | number): void {
  if (value === 'opt-out') optOutOfMentor()
  if (value === 'get-mentor') assignMentor()
}

/* ---- Movable modules ----
 * Two columns the person arranges by dragging a module's handle (or with the
 * arrow keys on it). The main column is the large one: modules there show
 * images. The side column is the small one: modules there go without images
 * to take less room. The arrangement is kept in this browser.
 */
type ColumnKey = 'main' | 'side'
const DEFAULT_LAYOUT: Record<ColumnKey, string[]> = {
  main: ['suggested-edits', 'daily-reads', 'review-changes', 'active-discussions'],
  side: ['impact', 'places', 'mentor'],
}
const LAYOUT_KEY = 'protowiki:places-home-layout'

function readLayout(): Record<string, string[]> {
  const fallback = { main: [...DEFAULT_LAYOUT.main], side: [...DEFAULT_LAYOUT.side] }
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null')
    if (!saved || !Array.isArray(saved.main) || !Array.isArray(saved.side)) return fallback
    const known = new Set([...DEFAULT_LAYOUT.main, ...DEFAULT_LAYOUT.side])
    const layout = {
      main: saved.main.filter((id: string) => known.has(id)),
      side: saved.side.filter((id: string) => known.has(id)),
    }
    // Modules added since the layout was saved go to their default column.
    for (const column of ['main', 'side'] as ColumnKey[]) {
      for (const id of DEFAULT_LAYOUT[column]) {
        if (!layout.main.includes(id) && !layout.side.includes(id)) layout[column].push(id)
      }
    }
    return layout
  } catch {
    return fallback
  }
}

const layout = ref<Record<string, string[]>>(readLayout())
watch(layout, (value) => {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(value))
  } catch {
    /* storage unavailable: the arrangement lasts until reload */
  }
})

const { draggingId, startDrag, onHandleKeydown } = useDragReorder('home-modules', layout)

const MODULE_TITLES: Record<string, string> = {
  'suggested-edits': 'Suggested edits',
  'daily-reads': 'Daily reads',
  'review-changes': 'Review changes',
  'active-discussions': 'Active discussions',
  places: 'Places that need you',
  impact: 'Your impact',
}
const moduleTitle = (id: string) => (id === 'mentor' ? mentorTitle.value : MODULE_TITLES[id])

function isModuleShown(id: string): boolean {
  if (id === 'review-changes' || id === 'active-discussions') return showEditorModules.value
  return true
}

const columns = computed(() => [
  { key: 'main' as ColumnKey, size: 'large' as const },
  { key: 'side' as ColumnKey, size: 'small' as const },
])

const router = useRouter()
const viewAllPlaces = () => router.push('/places/explore')
</script>

<template>
  <ChromeWrapper :last-edited-notice="false">
    <!-- The Home draws its own header: the greeting over production's page tabs. -->
    <SpecialPageWrapper
      :title="null"
      class="home-page"
    >
      <HomePageHeader :title="pageTitle" />

      <div
        class="home-columns"
        :class="{ 'home-columns--split': isSplit }"
      >
        <div
          v-for="column in columns"
          :key="column.key"
          class="home-modules"
          :class="[`home-modules--${column.key}`, `home-modules--${column.size}`]"
          data-drag-group="home-modules"
          :data-drag-list="column.key"
        >
          <template
            v-for="id in layout[column.key]"
            :key="id"
          >
            <div
              v-if="isModuleShown(id)"
              class="home-module-slot"
              :class="{ 'home-module-slot--dragging': draggingId === id }"
              :data-drag-item="id"
            >
              <HomeSectionFrame
                :id="id"
                :title="moduleTitle(id)"
              >
                <template #actions>
                  <CdxButton
                    v-if="id === 'places'"
                    action="progressive"
                    weight="quiet"
                    @click="viewAllPlaces"
                  >
                    View all
                  </CdxButton>
                  <HomeModuleMenu
                    v-if="id === 'suggested-edits'"
                    :menu="SUGGESTED_EDITS_MENU"
                  />
                  <HomeModuleMenu
                    v-else-if="id === 'daily-reads'"
                    :menu="DAILY_READS_MENU"
                  />
                  <HomeModuleMenu
                    v-else-if="id === 'review-changes'"
                    :menu="REVIEW_CHANGES_MENU"
                  />
                  <HomeModuleMenu
                    v-else-if="id === 'mentor'"
                    :menu="mentorMenu"
                    @select="onMentorMenuSelect"
                  />
                  <DragHandle
                    :id="id"
                    :label="`Move ${moduleTitle(id)}`"
                    @pointerdown="startDrag(id, $event)"
                    @keydown="onHandleKeydown(id, $event)"
                  />
                </template>

                <HomeSuggestedEdits v-if="id === 'suggested-edits'" />
                <HomeDailyReads v-else-if="id === 'daily-reads'" />
                <HomeReviewChanges v-else-if="id === 'review-changes'" />
                <HomeActiveDiscussions v-else-if="id === 'active-discussions'" />
                <PlacesModule
                  v-else-if="id === 'places'"
                  :size="column.size"
                />
                <HomeImpact v-else-if="id === 'impact'" />
                <HomeMentor v-else-if="id === 'mentor'" />
              </HomeSectionFrame>
            </div>
          </template>
        </div>
      </div>
    </SpecialPageWrapper>
  </ChromeWrapper>
</template>

<style scoped>
.home-page {
  padding-bottom: var(--spacing-300);
}

/* PROTOWIKI+ SpecialPageWrapper: mobile gutter is the desktop one. */
.home-page[data-skin='mobile'] {
  padding-inline: var(--spacing-100);
}

/*
 * PROTOWIKI+ SpecialPageWrapper: no content-width option (it clamps at ~1596px).
 * Vector: the column `Special:CreateAccount` uses — 984px of content inside the
 * wrapper's own padding — rather than the special page's ~1596px clamp.
 */
.home-page[data-skin='desktop'] {
  max-width: calc(984px + 2 * var(--spacing-150));
}

.home-modules {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-200);
  /* An emptied column stays a place to drop modules back into. */
  min-height: var(--size-800);
}

.home-module-slot {
  min-width: 0;
  border-radius: var(--border-radius-base);
  transition: box-shadow var(--transition-duration-base);
}

/* The module being moved: lifted, so it reads as picked up. */
.home-module-slot--dragging {
  outline: var(--border-width-thick) var(--border-style-base) var(--border-color-progressive);
  outline-offset: var(--spacing-50);
  box-shadow: var(--box-shadow-large);
  background-color: var(--background-color-base);
}

.home-module-slot :deep(.home-section-frame__actions) {
  gap: var(--spacing-25);
}

/* Small column: modules go without images to take less room. */
.home-modules--small :deep(.home-article-cards .cdx-card__thumbnail),
.home-modules--small :deep(.home-card-skeleton__image) {
  display: none;
}

/* Each desktop module is a block of cards, so it needs a wider break between. */
.home-page[data-skin='desktop'] .home-modules {
  gap: var(--spacing-300);
  margin-top: var(--spacing-100);
}

/* Mobile: one column, the main column's modules first, with the modules' own gap between. */
.home-columns {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-200);
}

/* Desktop: 60/40, each column's modules from the top. */
.home-columns--split {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  align-items: start;
  column-gap: var(--spacing-200);
}

/*
 * Narrow desktop: one column. With the side column's own top margin, the row
 * gap makes the desktop modules' 48px break between the columns' modules.
 */
@media (max-width: 767px) {
  .home-columns--split {
    grid-template-columns: minmax(0, 1fr);
    row-gap: var(--spacing-200);
  }
}
</style>
