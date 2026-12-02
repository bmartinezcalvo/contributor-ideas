<script setup lang="ts">
/**
 * One place in a list: image, article, what it needs, and the "Add to your
 * plan" toggle — at the item's top-right corner when the list has room
 * (desktop), under the text when it doesn't.
 */
import { computed } from 'vue'
import { CdxIcon, CdxInfoChip, CdxThumbnail, CdxToggleButton } from '@wikimedia/codex'
import {
  cdxIconArticle,
  cdxIconBookmark,
  cdxIconBookmarkOutline,
  cdxIconCamera,
} from '@wikimedia/codex-icons'

import { formatDistance } from '../placesApi'
import type { PlanItem } from '../placesStore'

const props = defineProps<{
  place: PlanItem
  inPlan: boolean
  /** Items in a plan: on a subtle background, with a handle to reorder them. */
  planned?: boolean
}>()

const emit = defineEmits<{ toggle: [] }>()

const inPlanModel = computed({
  get: () => props.inPlan,
  set: () => emit('toggle'),
})

const articleUrl = (t: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`
const uploadUrl = (t: string) =>
  `https://commons.wikimedia.org/wiki/Special:UploadWizard?description=${encodeURIComponent(t)}`
</script>

<template>
  <div
    class="place"
    :class="{ 'place--planned': planned, 'place--has-handle': $slots.handle }"
  >
    <span
      v-if="$slots.handle"
      class="place__handle"
    >
      <slot name="handle" />
    </span>
    <CdxThumbnail
      :thumbnail="place.thumbnail ? { url: place.thumbnail } : null"
      :placeholder-icon="cdxIconCamera"
      class="place__thumb"
    />
    <div class="place__body">
      <a
        :href="articleUrl(place.title)"
        target="_blank"
        rel="noopener"
        class="place__title"
      >{{ place.title }}</a>
      <small
        v-if="place.description"
        class="place__desc"
      >{{ place.description }}</small>
      <div class="place__meta">
        <small class="place__dist">{{ formatDistance(place.distance) }}</small>
        <CdxInfoChip
          v-if="place.needs.includes('photo')"
          :icon="cdxIconCamera"
        >
          Needs a photo
        </CdxInfoChip>
        <CdxInfoChip
          v-if="place.needs.includes('info')"
          :icon="cdxIconArticle"
        >
          Needs more information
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
.place--has-handle {
  grid-template-columns: auto auto minmax(0, 1fr);
  grid-template-areas:
    'handle thumb body'
    'handle thumb toggle';
  column-gap: var(--spacing-50);
}
.place--planned {
  background-color: var(--background-color-neutral-subtle);
}
.place__handle {
  grid-area: handle;
  align-self: center;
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
  .place--has-handle {
    grid-template-columns: auto auto minmax(0, 1fr) auto;
    grid-template-areas: 'handle thumb body toggle';
  }
  .place__toggle {
    align-self: start;
    justify-self: end;
  }
}
</style>
