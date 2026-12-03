<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CdxAccordion,
  CdxButton,
  CdxButtonGroup,
  CdxField,
  CdxIcon,
  CdxInfoChip,
  CdxMessage,
  CdxTab,
  CdxTabs,
  CdxTextInput,
  CdxThumbnail,
} from '@wikimedia/codex'
import {
  cdxIconArticle,
  cdxIconArticleAdd,
  cdxIconCheck,
  cdxIconClock,
  cdxIconEdit,
  cdxIconSpeechBubbles,
  cdxIconEye,
  cdxIconHeart,
  cdxIconLanguage,
  cdxIconUpload,
  cdxIconUserContributions,
  cdxIconUserGroup,
} from '@wikimedia/codex-icons'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import { useConfig } from '@/composables/useConfig'
import { preservedQueryFromLocationQuery } from '@/appearance'
import {
  initial,
  markPublished,
  secondOpinions,
  simulateReply,
  type SecondOpinionRequest,
} from '../second-opinion/secondOpinionStore'
import { pageDetails } from '../places/placesApi'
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
const loaded = ref<Contribution[]>(FIXTURE_CONTRIBUTIONS)
const isFixture = ref(true)
const loading = ref(false)
const error = ref<string | null>(null)
let controller: AbortController | null = null

async function load(name: string) {
  const clean = name.trim()
  if (!clean) {
    username.value = FIXTURE_USER
    loaded.value = FIXTURE_CONTRIBUTIONS
    isFixture.value = true
    error.value = null
    return
  }
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = null
  try {
    loaded.value = await fetchContributions(clean, controller.signal)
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

/* ---- Second opinions (this browser's, on the example account) ---- */
const route = useRoute()
const router = useRouter()
/** Opens the article in the editor with the second opinion's comments beside it. */
const openReview = (id: string) => {
  const article = secondOpinions.value.find((r) => r.id === id)?.article ?? ''
  return router.push({
    path: '/second-opinion',
    query: { ...preservedQueryFromLocationQuery(route.query), title: article, review: id },
  })
}

/** Edits you asked about: waiting, reviewed, or published after the review. */
function fromRequest(r: SecondOpinionRequest, n: number): Contribution {
  const first = r.blocks[0] ?? { before: '', after: '' }
  const size = r.blocks.reduce((t, b) => t + b.after.length - b.before.length, 0)
  return {
    id: -1 - n,
    requestId: r.id,
    title: r.article,
    section: r.section,
    summary: r.summary,
    timestamp: r.createdAt,
    sizeDiff: size,
    status: r.status === 'waiting' ? 'second-opinion' : r.status === 'reviewed' ? 'reviewed' : 'live',
    askedTo: r.reviewer,
    reviewedBy: r.review ? r.reviewerName : undefined,
    verdict: r.review?.verdict,
    commentCount: r.review?.comments.length,
    viewsSince: 0,
    diff: first,
  }
}
const sentItems = computed(() =>
  secondOpinions.value.filter((r) => r.direction === 'sent').map(fromRequest),
)
/** Someone asked you to look at their edit. */
const received = computed(() =>
  isFixture.value
    ? secondOpinions.value.filter((r) => r.direction === 'received' && r.status !== 'published')
    : [],
)

const items = computed<Contribution[]>(() =>
  isFixture.value
    ? [...sentItems.value, ...loaded.value].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    : loaded.value,
)

/* ---- Create something new ---- */
const CREATE = [
  { value: 'new', label: 'New page', icon: cdxIconArticleAdd },
  { value: 'upload', label: 'Upload media', icon: cdxIconUpload },
  { value: 'translate', label: 'Translation', icon: cdxIconLanguage },
]
const CREATE_URL: Record<string, string> = {
  new: 'https://en.wikipedia.org/wiki/Wikipedia:Article_wizard',
  upload: 'https://commons.wikimedia.org/wiki/Special:UploadWizard',
  translate: 'https://en.wikipedia.org/wiki/Special:ContentTranslation',
}
const onCreate = (value: string | number) => openExternal(CREATE_URL[value])

/* ---- Each article's photo, for the row thumbnail ---- */
const thumbs = ref<Record<string, string | undefined>>({})
watch(
  () => [...new Set(items.value.map((i) => i.title))],
  async (titles) => {
    const missing = titles.filter((t) => !(t in thumbs.value))
    if (!missing.length) return
    for (const t of missing) thumbs.value[t] = undefined
    try {
      const found = await pageDetails(missing)
      for (const t of missing) thumbs.value[t] = found[t]?.thumbnail
    } catch {
      /* rows show the placeholder */
    }
  },
  { immediate: true },
)

/** Diff: inline when we have the change, the draft for second opinions, else on Wikipedia. */
function onDiff(i: Contribution) {
  if (i.requestId) void openReview(i.requestId)
  else if (i.diff) openDiff.value = openDiff.value === i.id ? null : i.id
  else openExternal(diffUrl(i.id))
}

/* ---- Filters ---- */
type Filter = 'all' | Exclude<EditStatus, 'reviewed'>
const filter = ref<Filter>('all')
const TABS: { name: Filter; label: string }[] = [
  { name: 'all', label: 'All' },
  { name: 'live', label: 'Live' },
  { name: 'edited-since', label: 'Edited since' },
  { name: 'reverted', label: 'Undone' },
  { name: 'second-opinion', label: 'Not published' },
]
/** "Not published" holds both: waiting for the second opinion, and reviewed. */
const inFilter = (i: Contribution, f: Filter) =>
  f === 'all' ||
  i.status === f ||
  (f === 'second-opinion' && i.status === 'reviewed')
const count = (s: Filter) => items.value.filter((i) => inFilter(i, s)).length
const visibleTabs = computed(() => TABS.filter((t) => t.name === 'all' || count(t.name) > 0))
watch(loaded, () => (filter.value = 'all'))

const filtered = computed(() => items.value.filter((i) => inFilter(i, filter.value)))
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
const unpublished = (i: Contribution) => i.status === 'second-opinion' || i.status === 'reviewed'
const published = computed(() => items.value.filter((i) => !unpublished(i)))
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
/** What kind of feedback the edit got. */
const STATUS: Record<
  EditStatus,
  { label: string; chip: 'success' | 'notice' | 'error' | 'warning'; icon?: any; pending?: boolean }
> = {
  live: { label: 'Accepted', chip: 'success' },
  'edited-since': { label: 'Edited since', chip: 'notice', icon: cdxIconUserGroup },
  reverted: { label: 'Reverted', chip: 'error' },
  'second-opinion': { label: 'Waiting for review', chip: 'notice', icon: cdxIconClock, pending: true },
  reviewed: { label: 'Review received', chip: 'notice', icon: cdxIconSpeechBubbles },
}

function explanation(i: Contribution): string {
  switch (i.status) {
    case 'live':
      if (i.requestId && i.reviewedBy) return `Published after ${i.reviewedBy} reviewed it.`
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
    case 'reviewed': {
      const what =
        i.verdict === 'good' ? 'thinks it’s ready to publish' : 'suggests some changes first'
      const n = i.commentCount ?? 0
      return `Not published yet. ${i.reviewedBy} ${what}${n ? `, and left ${n === 1 ? 'a comment' : `${n} comments`}` : ''}.`
    }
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
      <CdxButtonGroup
        class="contribs__create"
        :buttons="CREATE"
        @click="onCreate"
      />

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

      <!-- Someone asked you for a second opinion -->
      <section
        v-if="received.length"
        class="contribs__asked"
      >
        <h3 class="contribs__asked-h">
          <CdxIcon :icon="cdxIconSpeechBubbles" /> Asked for your opinion
        </h3>
        <ul class="contribs__list">
          <li
            v-for="r in received"
            :key="r.id"
            class="edit edit--asked"
          >
            <span
              class="contribs__avatar"
              aria-hidden="true"
            >{{ initial(r.author) }}</span>
            <div class="edit__main">
              <p class="edit__asked-text">
                <strong>{{ r.author }}</strong> asked for your opinion on their edit to
                <strong>{{ r.article }}</strong><template v-if="r.section">
                  › {{ r.section }}
                </template>
                <span class="edit__time"> · {{ timeLabel(r.createdAt) }}</span>
              </p>
              <p
                v-if="r.message"
                class="edit__asked-message"
              >
                “{{ r.message }}”
              </p>
              <div class="edit__status">
                <CdxInfoChip
                  :status="r.status === 'reviewed' ? 'success' : 'notice'"
                  :icon="r.status === 'reviewed' ? cdxIconCheck : cdxIconClock"
                >
                  {{ r.status === 'reviewed' ? 'Review sent' : 'Waiting for your review' }}
                </CdxInfoChip>
              </div>
              <div class="edit__actions">
                <CdxButton
                  size="small"
                  :action="r.status === 'reviewed' ? 'default' : 'progressive'"
                  :weight="r.status === 'reviewed' ? 'normal' : 'primary'"
                  @click="openReview(r.id)"
                >
                  {{ r.status === 'reviewed' ? 'See your review' : 'Review the edit' }}
                </CdxButton>
              </div>
            </div>
          </li>
        </ul>
      </section>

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
          >
            <CdxThumbnail
              :thumbnail="thumbs[i.title] ? { url: thumbs[i.title]! } : null"
              :placeholder-icon="cdxIconArticle"
              class="edit__thumb"
            />
            <div class="edit__main">
              <div class="edit__head">
                <a
                  :href="articleUrl(i.title)"
                  target="_blank"
                  rel="noopener"
                  class="edit__title"
                >{{ i.title }}</a>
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
                <a
                  v-if="!isMobile"
                  href="#"
                  class="edit__diff-link"
                  @click.prevent="onDiff(i)"
                ><CdxIcon :icon="cdxIconEye" /> Diff</a>
              </div>
              <p class="edit__summary">
                <template v-if="i.summary">
                  {{ i.summary }}
                </template>
                <span
                  v-else
                  class="edit__muted"
                >No edit summary</span>
                · {{ timeLabel(i.timestamp) }}
              </p>

              <!-- Reverted: the chip, then who and why beside "Try again" -->
              <CdxInfoChip
                v-if="i.status === 'reverted'"
                status="error"
                class="edit__chip"
              >
                {{ STATUS.reverted.label }}
              </CdxInfoChip>

              <div class="edit__foot">
                <p
                  v-if="i.status === 'reverted'"
                  class="edit__why"
                >
                  <template v-if="i.revertedBy">
                    Undone by
                    <a
                      :href="talkUrl(i.revertedBy)"
                      target="_blank"
                      rel="noopener"
                    >{{ i.revertedBy }}</a>.
                    <em>
                      <template v-if="i.revertReason">Reason: {{ i.revertReason }}. </template>
                      Edits with a source are much more likely to stay.
                    </em>
                  </template>
                  <template v-else>
                    Someone undid this edit. <em>Edits with a source are much more likely to stay.</em>
                  </template>
                </p>
                <p
                  v-else
                  class="edit__why"
                >
                  <CdxInfoChip
                    :status="STATUS[i.status].chip"
                    :icon="STATUS[i.status].icon"
                    class="edit__chip"
                    :class="{ 'edit__chip--pending': STATUS[i.status].pending }"
                  >
                    {{ STATUS[i.status].label }}
                  </CdxInfoChip>
                  {{ explanation(i) }}
                </p>

                <div
                  v-if="i.status === 'reverted'"
                  class="edit__actions"
                >
                  <CdxButton size="small">
                    Try again
                  </CdxButton>
                </div>
                <div
                  v-else-if="i.status === 'second-opinion'"
                  class="edit__actions"
                >
                  <CdxButton
                    v-if="i.requestId"
                    size="small"
                    weight="quiet"
                    @click="simulateReply(i.requestId)"
                  >
                    Simulate a reply (prototype)
                  </CdxButton>
                  <CdxButton
                    size="small"
                    @click="onDiff(i)"
                  >
                    View your draft
                  </CdxButton>
                  <CdxButton
                    size="small"
                    action="progressive"
                    @click="i.requestId && markPublished(i.requestId)"
                  >
                    Publish
                  </CdxButton>
                </div>
                <div
                  v-else-if="i.status === 'reviewed' && i.requestId"
                  class="edit__actions"
                >
                  <CdxButton
                    size="small"
                    @click="openReview(i.requestId)"
                  >
                    See {{ i.commentCount ? `comments (${i.commentCount})` : 'review' }}
                  </CdxButton>
                  <CdxButton
                    size="small"
                    action="progressive"
                    @click="markPublished(i.requestId)"
                  >
                    Publish
                  </CdxButton>
                </div>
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
.contribs__create {
  margin-bottom: var(--spacing-150);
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

/* One edit: thumbnail | title, summary, feedback chip; actions bottom right */
.edit {
  display: flex;
  gap: var(--spacing-100);
  margin: 0;
  padding: var(--spacing-100);
}
.edit + .edit {
  border-top: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
}
.edit__thumb {
  flex-shrink: 0;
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
.edit__muted {
  color: var(--color-subtle);
}
.edit__size {
  margin-inline-start: auto;
}
.edit__size--add {
  color: var(--color-success);
}
.edit__size--del {
  color: var(--color-destructive);
}
.edit__diff-link {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-25);
  white-space: nowrap;
}
.edit__summary {
  margin: var(--spacing-12) 0 var(--spacing-50);
  color: var(--color-subtle);
}
.edit__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--spacing-50) var(--spacing-100);
}
.edit__why {
  flex: 1 1 20rem;
  margin: 0;
  color: var(--color-subtle);
}
.edit__chip {
  margin-inline-end: var(--spacing-50);
  vertical-align: middle;
}
.edit__main > .edit__chip {
  margin-bottom: var(--spacing-50);
}
.edit__time {
  color: var(--color-subtle);
}
.edit__status {
  margin-top: var(--spacing-50);
}
/* CODEX+ CdxInfoChip: a custom icon only shows on notice chips; waiting reads as warning (yellow). */
.edit__chip--pending {
  border-color: var(--border-color-warning);
  background-color: var(--background-color-warning-subtle);
}
.edit__chip--pending :deep(.cdx-info-chip__icon) {
  color: var(--color-icon-warning);
}
.edit__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--spacing-50);
  margin-inline-start: auto;
}
/* CODEX+ CdxButton: no caption-size button; small buttons with Codex Small (caption) text. */
.edit__actions :deep(.cdx-button) {
  font-size: var(--font-size-small);
  line-height: var(--line-height-small);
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
/* Asked for your opinion */
.contribs__asked {
  margin-bottom: var(--spacing-150);
}
/* Codex Heading 4 */
.contribs__asked-h {
  display: flex;
  align-items: center;
  gap: var(--spacing-50);
  margin: 0 0 var(--spacing-50);
  padding: 0;
  border: 0;
  font-family: var(--font-family-base);
  font-size: var(--font-size-large);
  font-weight: var(--font-weight-bold);
  line-height: var(--line-height-large);
}
.edit__asked-text {
  margin: 0;
}
.edit__asked-message {
  margin: var(--spacing-25) 0 var(--spacing-50);
  color: var(--color-subtle);
}
.contribs__avatar {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--size-200);
  height: var(--size-200);
  border-radius: var(--border-radius-circle);
  background: var(--background-color-progressive);
  color: var(--color-inverted-fixed);
  font-weight: var(--font-weight-bold);
}
.contribs__avatar--small {
  width: var(--size-125);
  height: var(--size-125);
  border: var(--border-width-base) var(--border-style-base) var(--color-inverted-fixed);
  font-size: var(--font-size-x-small);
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
