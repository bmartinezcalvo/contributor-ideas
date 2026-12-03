<script setup lang="ts">
/**
 * One place in a list: image, article, what it needs, and the "Add to your
 * plan" toggle — at the item's top-right corner when the list has room
 * (desktop), under the text when it doesn't.
 *
 * Clicking the item opens its article in the Visual Editor, scrolled to the
 * suggestion for what it needs (the list's tab first), as Suggested edits do.
 */
import { computed } from 'vue'
import { CdxIcon, CdxInfoChip, CdxThumbnail, CdxToggleButton } from '@wikimedia/codex'
import type { Icon } from '@wikimedia/codex-icons'
import {
  cdxIconArticle,
  cdxIconBookmark,
  cdxIconBookmarkOutline,
  cdxIconCamera,
  cdxIconLightbulb,
  cdxIconQuotes,
} from '@wikimedia/codex-icons'

import { VISUAL_EDITOR_TEMPLATE_PATH } from '@/composables/webTemplatePaths'
import { useWikiPrototypeNavigation } from '@/composables/useWikiPrototypeNavigation'
import { editorTask, formatDistance, NEED_LABEL, type Need } from '../placesApi'
import type { PlanItem } from '../placesStore'

const props = defineProps<{
  place: PlanItem
  inPlan: boolean
  /** Items in a plan: on a subtle background. */
  planned?: boolean
  /** The need the editor opens on when the article has it (the list's tab). */
  preferredNeed?: Need
}>()

const emit = defineEmits<{ toggle: [] }>()

const inPlanModel = computed({
  get: () => props.inPlan,
  set: () => emit('toggle'),
})

const NEED_ICON: Record<Need, Icon> = {
  photo: cdxIconCamera,
  info: cdxIconArticle,
  citations: cdxIconQuotes,
  fixes: cdxIconLightbulb,
}
const needs = computed(() => (Object.keys(NEED_LABEL) as Need[]).filter((n) => props.place.needs.includes(n)))

const { navigateToWikiPrototype, resolveWikiPrototypeUrl } = useWikiPrototypeNavigation()
const editorQuery = computed(() => {
  const task = editorTask(props.place.needs, props.preferredNeed)
  return task ? { task } : undefined
})
const editorUrl = computed(
  () => resolveWikiPrototypeUrl(VISUAL_EDITOR_TEMPLATE_PATH, props.place.title, editorQuery.value) ?? undefined,
)

function openInEditor(): void {
  navigateToWikiPrototype(VISUAL_EDITOR_TEMPLATE_PATH, props.place.title, editorQuery.value)
}

/** The title link, or anywhere on the item that isn't another control. Modified clicks open a new tab. */
function onClick(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0) return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const target = event.target as Element
  const control = target.closest('a, button')
  if (control && !control.classList.contains('place__title')) return
  event.preventDefault()
  openInEditor()
}

const uploadUrl = (t: string) =>
  `https://commons.wikimedia.org/wiki/Special:UploadWizard?description=${encodeURIComponent(t)}`
</script>

<template>
  <div
    class="place"
    :class="{ 'place--planned': planned }"
    @click="onClick"
  >
    <CdxThumbnail
      :thumbnail="place.thumbnail ? { url: place.thumbnail } : null"
      :placeholder-icon="cdxIconCamera"
      class="place__thumb"
    />
    <div class="place__body">
      <a
        :href="editorUrl"
        class="place__title"
      >{{ place.title }}</a>
      <small
        v-if="place.description"
        class="place__desc"
      >{{ place.description }}</small>
      <div class="place__meta">
        <small
          v-if="place.distance !== undefined"
          class="place__dist"
        >{{ formatDistance(place.distance) }}</small>
        <CdxInfoChip
          v-for="need in needs"
          :key="need"
          :icon="NEED_ICON[need]"
        >
          {{ NEED_LABEL[need] }}
        </CdxInfoChip>
      </div>
      <a
        v-if="place.needs.includes('photo')"
        class="place__photo cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--size-small cdx-button--weight-quiet cdx-button--action-progressive"
        :href="uploadUrl(place.title)"
        target="_blank"
        rel="noopener"
      >
        <CdxIcon :icon="cdxIconCamera" /> I have a photo
      </a>
    </div>
    <div class="place__toggle">
      <CdxToggleButton
        v-model="inPlanModel"
        quiet
        size="medium"
      >
        <CdxIcon :icon="inPlan ? cdxIconBookmark : cdxIconBookmarkOutline" />
        {{ inPlan ? 'In your plan' : 'Add to your plan' }}
      </CdxToggleButton>
    </div>
  </div>
</template>

<style scoped>
/*
 * Narrow: the toggle sits under the text. Wide (the list's container query
 * below): it moves to the item's top-right corner.
 */
.place {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas:
    'thumb body'
    'thumb toggle';
  column-gap: var(--spacing-75);
  row-gap: var(--spacing-25);
  padding: var(--spacing-75) var(--spacing-50);
  border-bottom: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
}
.place:hover {
  background-color: var(--background-color-interactive-subtle--hover);
}
.place--planned {
  background-color: var(--background-color-neutral-subtle);
}
.place__thumb {
  grid-area: thumb;
}
.place__body {
  grid-area: body;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--spacing-25);
}
.place__toggle {
  grid-area: toggle;
  justify-self: start;
}
.place__title {
  font-weight: var(--font-weight-bold);
}
.place__desc,
.place__dist {
  color: var(--color-subtle);
}
.place__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-50);
}

@container places-list (min-width: 560px) {
  .place {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'thumb body toggle';
  }
  .place__toggle {
    align-self: start;
    justify-self: end;
  }
}
</style>
