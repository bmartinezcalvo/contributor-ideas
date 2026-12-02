<script setup lang="ts">
/** Home module: the person's places, and how many nearby articles need something. */
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CdxButton, CdxIcon, CdxThumbnail } from '@wikimedia/codex'
import { cdxIconCamera, cdxIconMapPin, cdxIconNext } from '@wikimedia/codex-icons'

import { articlesNear, coordinatesOf, thumbnailsOf } from './placesApi'
import { KIND_LABEL, savedPlaces } from './placesStore'

const props = withDefaults(
  defineProps<{
    /** `large` (main Home column): rows with the place's image. `small` (side column): text only. */
    size?: 'large' | 'small'
  }>(),
  { size: 'small' },
)

const thumbnails = ref<Record<string, string>>({})
async function loadThumbnails() {
  if (props.size !== 'large') return
  const missing = savedPlaces.value
    .slice(0, 3)
    .map((p) => p.title)
    .filter((t) => !(t in thumbnails.value))
  if (!missing.length) return
  try {
    thumbnails.value = { ...thumbnails.value, ...(await thumbnailsOf(missing)) }
  } catch {
    /* no images, the rows still work */
  }
}
watch(() => [props.size, savedPlaces.value.length], loadThumbnails, { immediate: true })

const EXPLORE = '/places/explore'
const router = useRouter()
const counts = ref<Record<string, number | null>>({})

async function loadCounts() {
  for (const p of savedPlaces.value.slice(0, 3)) {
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
onMounted(loadCounts)
watch(savedPlaces, loadCounts, { deep: true })

const go = (query: Record<string, string> = {}) => router.push({ path: EXPLORE, query })
</script>

<template>
  <div
    class="places-module"
    :class="`places-module--${size}`"
  >
    <template v-if="!savedPlaces.length">
      <p class="places-module__text">
        Going somewhere, or got a free day? Tell us where, and we'll show you places whose articles
        need a photo or more information.
      </p>
      <div class="places-module__actions">
        <CdxButton
          action="progressive"
          @click="go()"
        >
          Add a place
        </CdxButton>
        <CdxButton
          weight="quiet"
          @click="go({ mode: 'near' })"
        >
          <CdxIcon :icon="cdxIconMapPin" /> What's near me?
        </CdxButton>
      </div>
    </template>

    <template v-else>
      <ul class="places-module__list">
        <li
          v-for="p in savedPlaces.slice(0, 3)"
          :key="p.title"
        >
          <button
            class="places-module__row"
            @click="go({ place: p.title })"
          >
            <CdxThumbnail
              v-if="size === 'large'"
              :thumbnail="thumbnails[p.title] ? { url: thumbnails[p.title] } : null"
              :placeholder-icon="cdxIconMapPin"
              class="places-module__thumb"
            />
            <span class="places-module__name">
              <strong>{{ p.title }}</strong>
              <small>{{ KIND_LABEL[p.kind] }}</small>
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
      <div class="places-module__actions">
        <CdxButton
          weight="quiet"
          @click="go()"
        >
          Add a place
        </CdxButton>
        <CdxButton
          weight="quiet"
          @click="go({ mode: 'near' })"
        >
          <CdxIcon :icon="cdxIconMapPin" /> What's near me?
        </CdxButton>
      </div>
    </template>
  </div>
</template>

<style scoped>
.places-module {
  padding: var(--spacing-100);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
  background: var(--background-color-base);
}
.places-module__text {
  margin-top: 0;
}
.places-module__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-50);
}
.places-module__list {
  list-style: none;
  margin: 0 0 var(--spacing-50);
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
  padding: var(--spacing-50) 0;
  border: 0;
  border-bottom: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  background: none;
  color: var(--color-base);
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.places-module--large .places-module__row {
  padding: var(--spacing-75) 0;
}
.places-module--large .places-module__thumb {
  flex-shrink: 0;
}
.places-module__name {
  flex: 1;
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
}
</style>
