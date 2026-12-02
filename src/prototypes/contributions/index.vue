<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  CdxAccordion,
  CdxButton,
  CdxField,
  CdxIcon,
  CdxInfoChip,
  CdxMessage,
  CdxTab,
  CdxTabs,
  CdxTextInput,
} from '@wikimedia/codex'
import {
  cdxIconClock,
  cdxIconEdit,
  cdxIconEye,
  cdxIconHeart,
  cdxIconUserContributions,
  cdxIconUserGroup,
} from '@wikimedia/codex-icons'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import { useConfig } from '@/composables/useConfig'
import { globalSkin } from '@/theme'
import {
  compact,
  dayLabel,
  fetchContributions,
  FIXTURE_CONTRIBUTIONS,
  FIXTURE_USER,
  timeLabel,
  type Contribution,
  type EditStatus,
} from './contributionsData'

definePage({
  meta: {
    category: 'prototype',
    platform: 'web',
    icon: cdxIconUserContributions,
  },
})

const isMobile = computed(() => globalSkin.value === 'mobile')
const { user, realUsername } = useConfig()

const username = ref(FIXTURE_USER)
const usernameInput = ref('')
const items = ref<Contribution[]>(FIXTURE_CONTRIBUTIONS)
const isFixture = ref(true)
const loading = ref(false)
const error = ref<string | null>(null)
let controller: AbortController | null = null

async function load(name: string) {
  const clean = name.trim()
  if (!clean) {
    username.value = FIXTURE_USER
    items.value = FIXTURE_CONTRIBUTIONS
    isFixture.value = true
    error.value = null
    return
  }
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = null
  try {
    items.value = await fetchContributions(clean, controller.signal)
    username.value = clean
    isFixture.value = false
  } catch (e: any) {
    if (e?.name !== 'AbortError') error.value = `Couldn't load contributions for ${clean}.`
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (user.value === 'real' && realUsername.value) {
    usernameInput.value = realUsername.value
    load(realUsername.value)
  }
})

/* ---- Filters ---- */
type Filter = 'all' | EditStatus
const filter = ref<Filter>('all')
const TABS: { name: Filter; label: string }[] = [
  { name: 'all', label: 'All' },
  { name: 'live', label: 'Live' },
  { name: 'edited-since', label: 'Edited since' },
  { name: 'reverted', label: 'Undone' },
  { name: 'second-opinion', label: 'Not published' },
]
const count = (s: Filter) =>
  s === 'all' ? items.value.length : items.value.filter((i) => i.status === s).length
const visibleTabs = computed(() => TABS.filter((t) => t.name === 'all' || count(t.name) > 0))
watch(items, () => (filter.value = 'all'))

const filtered = computed(() =>
  filter.value === 'all' ? items.value : items.value.filter((i) => i.status === filter.value),
)
const groups = computed(() => {
  const out: { label: string; items: Contribution[] }[] = []
  for (const item of filtered.value) {
    const label = dayLabel(item.timestamp)
    const last = out[out.length - 1]
    if (last?.label === label) last.items.push(item)
    else out.push({ label, items: [item] })
  }
  return out
})

/* ---- Summary ---- */
const published = computed(() => items.value.filter((i) => i.status !== 'second-opinion'))
const stillLive = computed(
  () => published.value.filter((i) => i.status === 'live' || i.status === 'edited-since').length,
)
const thanksCount = computed(() => items.value.reduce((n, i) => n + (i.thanks?.length ?? 0), 0))
/* Readers who saw the article since each live edit: counted once per article (the latest edit's figure). */
const readers = computed(() => {
  const seen = new Map<string, number>()
  for (const i of published.value)
    if (i.status !== 'reverted' && i.viewsSince && !seen.has(i.title))
      seen.set(i.title, i.viewsSince)
  return [...seen.values()].reduce((a, b) => a + b, 0)
})

/* ---- Status copy ---- */
const STATUS: Record<
  EditStatus,
  { label: string; chip: 'success' | 'notice' | 'error' | 'warning' }
> = {
  live: { label: 'Live', chip: 'success' },
  'edited-since': { label: 'Live · edited since', chip: 'notice' },
  reverted: { label: 'Undone', chip: 'error' },
  'second-opinion': { label: 'Waiting for a second opinion', chip: 'notice' },
}

function explanation(i: Contribution): string {
  switch (i.status) {
    case 'live':
      return i.viewsSince
        ? `Still in the article. About ${compact(i.viewsSince)} readers have seen it since.`
        : 'Still in the article, exactly as you left it.'
    case 'edited-since':
      return i.editedSinceBy
        ? `Still in the article. ${i.editedSinceBy === 1 ? '1 person has' : `${i.editedSinceBy} people have`} edited it since, so your words may have changed.`
        : 'Still in the article. Other people have edited it since, so your words may have changed.'
    case 'reverted':
      return ''
    case 'second-opinion':
      return `Not published yet. You asked ${i.askedTo} to take a look.`
  }
}

const openDiff = ref<number | null>(null)
const openExternal = (url: string) => window.open(url, '_blank', 'noopener')
const articleUrl = (t: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`
const diffUrl = (id: number) => `https://en.wikipedia.org/w/index.php?diff=prev&oldid=${id}`
const talkUrl = (u: string) =>
  `https://en.wikipedia.org/wiki/User_talk:${encodeURIComponent(u.replace(/ /g, '_'))}`
</script>

<template>
  <ChromeWrapper :last-edited-notice="false">
    <SpecialPageWrapper
      title="Your contributions"
      help
      class="contribs"
      :data-skin="isMobile ? 'mobile' : 'desktop'"
    >
      <p class="contribs__intro">
        <template v-if="isFixture">
          Example account: <strong>{{ username }}</strong>.
        </template>
        <template v-else>
          <strong>{{ username }}</strong> on English Wikipedia.
        </template>
        Every edit you make, and what happened to it.
      </p>

      <!-- Summary -->
      <div
        class="contribs__stats"
        role="list"
      >
        <div
          class="contribs__stat"
          role="listitem"
        >
          <span class="contribs__stat-value">{{ published.length }}</span>
          <small>edits published</small>
        </div>
        <div
          class="contribs__stat"
          role="listitem"
        >
          <span class="contribs__stat-value">{{ stillLive }}</span>
          <small>still live</small>
        </div>
        <div
          v-if="isFixture"
          class="contribs__stat"
          role="listitem"
        >
          <span class="contribs__stat-value">{{ compact(readers) }}</span>
          <small>readers since</small>
        </div>
        <div
          v-if="isFixture"
          class="contribs__stat"
          role="listitem"
        >
          <span class="contribs__stat-value">{{ thanksCount }}</span>
          <small>thanks</small>
        </div>
      </div>

      <CdxMessage
        v-if="error"
        type="error"
        class="contribs__error"
      >
        {{ error }}
      </CdxMessage>

      <!-- Filters -->
      <CdxTabs
        v-model:active="filter"
        class="contribs__tabs"
        :framed="false"
      >
        <CdxTab
          v-for="t in visibleTabs"
          :key="t.name"
          :name="t.name"
          :label="`${t.label} (${count(t.name)})`"
        />
      </CdxTabs>

      <p
        v-if="loading"
        class="contribs__empty"
      >
        Loading…
      </p>
      <p
        v-else-if="!filtered.length"
        class="contribs__empty"
      >
        No edits here yet.
      </p>

      <section
        v-for="g in groups"
        v-else
        :key="g.label"
        class="contribs__day"
      >
        <h3 class="contribs__day-label">
          {{ g.label }}
        </h3>
        <ul class="contribs__list">
          <li
            v-for="i in g.items"
            :key="i.id"
            class="edit"
            :class="`edit--${i.status}`"
          >
            <div class="edit__main">
              <div class="edit__head">
                <a
                  :href="articleUrl(i.title)"
                  target="_blank"
                  rel="noopener"
                  class="edit__title"
                >{{
                  i.title
                }}</a>
                <span
                  v-if="i.section"
                  class="edit__section"
                >› {{ i.section }}</span>
                <span
                  class="edit__size"
                  :class="i.sizeDiff >= 0 ? 'edit__size--add' : 'edit__size--del'"
                >
                  {{ i.sizeDiff > 0 ? '+' : '' }}{{ i.sizeDiff }}
                </span>
              </div>
              <p class="edit__summary">
                <template v-if="i.summary">
                  {{ i.summary }}
                </template>
                <span
                  v-else
                  class="edit__muted"
                >No edit summary</span>
                <span class="edit__time"> · {{ timeLabel(i.timestamp) }}</span>
              </p>

              <div class="edit__status">
                <CdxInfoChip
                  :status="STATUS[i.status].chip"
                  :icon="
                    i.status === 'second-opinion'
                      ? cdxIconClock
                      : i.status === 'edited-since'
                        ? cdxIconUserGroup
                        : undefined
                  "
                >
                  {{ STATUS[i.status].label }}
                </CdxInfoChip>
                <small
                  v-if="i.status !== 'reverted'"
                  class="edit__why"
                >{{ explanation(i) }}</small>
              </div>

              <!-- Undone: who, why, what to do next -->
              <div
                v-if="i.status === 'reverted'"
                class="edit__reverted"
              >
                <p class="edit__reverted-text">
                  <template v-if="i.revertedBy">
                    Undone by
                    <a
                      :href="talkUrl(i.revertedBy)"
                      target="_blank"
                      rel="noopener"
                    >{{
                      i.revertedBy
                    }}</a>.
                    <template v-if="i.revertReason">
                      Reason: {{ i.revertReason }}.
                    </template>
                  </template>
                  <template v-else>
                    Someone undid this edit.
                  </template>
                  Edits with a source are much more likely to stay.
                </p>
                <div class="edit__actions">
                  <CdxButton
                    v-if="i.diff"
                    size="small"
                    @click="openDiff = openDiff === i.id ? null : i.id"
                  >
                    {{ openDiff === i.id ? 'Hide' : 'See' }} what was undone
                  </CdxButton>
                  <CdxButton
                    v-else
                    size="small"
                    @click="openExternal(diffUrl(i.id))"
                  >
                    See your edit
                  </CdxButton>
                  <CdxButton
                    size="small"
                    weight="quiet"
                    action="progressive"
                  >
                    <CdxIcon :icon="cdxIconEdit" /> Try again with a source
                  </CdxButton>
                  <CdxButton
                    v-if="i.revertedBy && !i.revertedBy.includes('Bot')"
                    size="small"
                    weight="quiet"
                  >
                    Ask {{ i.revertedBy }} why
                  </CdxButton>
                </div>
              </div>

              <div
                v-if="i.status === 'second-opinion'"
                class="edit__actions"
              >
                <CdxButton
                  size="small"
                  @click="openDiff = openDiff === i.id ? null : i.id"
                >
                  See your draft
                </CdxButton>
                <CdxButton
                  size="small"
                  weight="quiet"
                  action="progressive"
                >
                  Publish now
                </CdxButton>
              </div>

              <div
                v-if="openDiff === i.id && i.diff"
                class="edit__diff"
              >
                <p
                  v-if="i.status === 'reverted'"
                  class="edit__diff-del"
                >
                  {{ i.diff.after }}
                </p>
                <template v-else>
                  <p class="edit__diff-del">
                    {{ i.diff.before }}
                  </p>
                  <p class="edit__diff-ins">
                    {{ i.diff.after }}
                  </p>
                </template>
              </div>

              <p
                v-if="i.thanks?.length"
                class="edit__thanks"
              >
                <CdxIcon
                  :icon="cdxIconHeart"
                  size="small"
                />
                <small>Thanked by {{ i.thanks.join(' and ') }}</small>
              </p>
            </div>

            <div
              v-if="!isMobile && i.status !== 'second-opinion'"
              class="edit__links"
            >
              <a
                :href="diffUrl(i.id)"
                target="_blank"
                rel="noopener"
              ><CdxIcon
                :icon="cdxIconEye"
                size="small"
              /> Diff</a>
            </div>
          </li>
        </ul>
      </section>

      <!-- Keeps production's search, folded away -->
      <CdxAccordion class="contribs__search">
        <template #title>
          Search for contributions
        </template>
        <form
          class="contribs__search-form"
          @submit.prevent="load(usernameInput)"
        >
          <CdxField>
            <CdxTextInput
              v-model="usernameInput"
              placeholder="Leave empty for the example account"
            />
            <template #label>
              Username
            </template>
          </CdxField>
          <CdxButton
            type="submit"
            action="progressive"
            weight="primary"
          >
            Show
          </CdxButton>
        </form>
      </CdxAccordion>
    </SpecialPageWrapper>
  </ChromeWrapper>
</template>

<style scoped>
.contribs[data-skin='desktop'] {
  max-width: calc(984px + 2 * var(--spacing-150));
}
.contribs[data-skin='mobile'] {
  padding-inline: var(--spacing-100);
}
.contribs__intro {
  margin: 0 0 var(--spacing-150);
  color: var(--color-subtle);
}

/* Summary tiles */
.contribs__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: var(--spacing-75);
  margin-bottom: var(--spacing-150);
}
.contribs__stat {
  display: flex;
  flex-direction: column;
  padding: var(--spacing-75) var(--spacing-100);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
  background: var(--background-color-base);
}
.contribs__stat small {
  color: var(--color-subtle);
}
/* Codex Heading 3 */
.contribs__stat-value {
  font-family: var(--font-family-base);
  font-size: var(--font-size-x-large);
  font-weight: var(--font-weight-bold);
  line-height: var(--line-height-x-large);
}
.contribs__error {
  margin-bottom: var(--spacing-100);
}
.contribs__tabs {
  margin-bottom: var(--spacing-100);
}
.contribs__tabs :deep(.cdx-tabs__content) {
  display: none;
}
.contribs__empty {
  color: var(--color-subtle);
}

/* Day groups */
.contribs__day {
  margin-bottom: var(--spacing-150);
}
/* Codex Small, bold-free; reads as a group label */
.contribs__day-label {
  margin: 0 0 var(--spacing-50);
  font-family: var(--font-family-base);
  font-size: var(--font-size-small);
  font-weight: var(--font-weight-normal);
  line-height: var(--line-height-small);
  color: var(--color-subtle);
}
.contribs__list {
  list-style: none;
  margin: 0;
  padding: 0;
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
}

/* One edit */
.edit {
  display: flex;
  gap: var(--spacing-100);
  margin: 0;
  padding: var(--spacing-100);
  border-left: var(--border-width-thick) var(--border-style-base) transparent;
}
.edit + .edit {
  border-top: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
}
.edit--reverted {
  border-left-color: var(--border-color-error);
}
.edit--second-opinion {
  border-left-color: var(--border-color-progressive);
}
.edit__main {
  flex: 1;
  min-width: 0;
}
.edit__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--spacing-25) var(--spacing-50);
}
.edit__title {
  font-weight: var(--font-weight-bold);
}
.edit__section,
.edit__time,
.edit__muted {
  color: var(--color-subtle);
}
.edit__size {
  margin-left: auto;
  font-size: var(--font-size-small);
  line-height: var(--line-height-small);
}
.edit__size--add {
  color: var(--color-success);
}
.edit__size--del {
  color: var(--color-destructive);
}
.edit__summary {
  margin: var(--spacing-12) 0 var(--spacing-50);
}
.edit__status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-50);
}
.edit__why {
  color: var(--color-subtle);
}
.edit__reverted {
  margin-top: var(--spacing-50);
}
.edit__reverted-text {
  margin: 0 0 var(--spacing-50);
}
.edit__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-50);
  margin-top: var(--spacing-50);
}
.edit__diff {
  margin-top: var(--spacing-75);
  padding: var(--spacing-75);
  border-radius: var(--border-radius-base);
  background: var(--background-color-interactive-subtle);
}
.edit__diff p {
  margin: 0;
  padding: var(--spacing-25) var(--spacing-50);
}
.edit__diff-del {
  background: var(--background-color-error-subtle);
  text-decoration: line-through;
}
.edit__diff-ins {
  background: var(--background-color-success-subtle);
}
.edit__thanks {
  display: flex;
  align-items: center;
  gap: var(--spacing-25);
  margin: var(--spacing-50) 0 0;
  color: var(--color-subtle);
}
.edit__links a {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-25);
  white-space: nowrap;
}
.contribs__search {
  margin-top: var(--spacing-200);
}
.contribs__search-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--spacing-75);
}
</style>
