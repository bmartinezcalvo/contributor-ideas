<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CdxButton,
  CdxDialog,
  CdxField,
  CdxIcon,
  CdxInfoChip,
  CdxRadio,
  CdxTextArea,
  CdxToast,
} from '@wikimedia/codex'
import { cdxIconNext, cdxIconPrevious, cdxIconSpeechBubbles } from '@wikimedia/codex-icons'

import ArticleLive from '@/components/article/ArticleLive.vue'
import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import {
  goToReviewChange,
  openSaveDialog,
  reviewChanges,
  reviewSession,
  secondOpinionFirst,
  secondOpinionHandler,
  type SecondOpinionBlock,
} from '@/components/visual-editor/secondOpinion'
import { preservedQueryFromLocationQuery } from '@/appearance'
import { useConfig } from '@/composables/useConfig'
import { useWikiPageTitleQuery } from '@/composables/useWikiPageTitleQuery'
import { ARTICLE_TEMPLATE_PATH, SAVED_PAGES_TEMPLATE_PATH } from '@/composables/webTemplatePaths'
import { globalSkin } from '@/theme'
import SecondOpinionDialog, { type SentTo } from './SecondOpinionDialog.vue'
import {
  addSentRequest,
  findRequest,
  initial,
  markPublished,
  saveComments,
  sendReview,
} from './secondOpinionStore'

definePage({
  meta: {
    category: 'prototype',
    platform: 'web',
    icon: cdxIconSpeechBubbles,
  },
})

const { titleFromQuery, setWikiPageTitle } = useWikiPageTitleQuery()
const { displayName } = useConfig()
const isMobile = computed(() => globalSkin.value === 'mobile')
const editing = ref(false)
const article = computed(() => titleFromQuery.value)
const resolvedTitle = ref('')

const dialogOpen = ref(false)
const blocks = ref<SecondOpinionBlock[]>([])
const summary = ref('')
const toast = ref<string | null>(null)

/* ---- Reviewing: `?review=<id>` opens a second opinion in the article, with comments ---- */
const route = useRoute()
const router = useRouter()
const reviewId = typeof route.query.review === 'string' ? route.query.review : null
const request = computed(() => (reviewId ? findRequest(reviewId) : undefined))
const sendOpen = ref(false)
const verdict = ref<'good' | 'changes'>('good')
const note = ref('')

function startSession() {
  const r = request.value
  if (!r) return
  const comments = JSON.parse(JSON.stringify(r.review?.comments ?? []))
  if (r.direction === 'received') {
    // Someone asked you: read their edit, comment on words, then send the review.
    reviewSession.value = {
      role: 'reviewer',
      you: displayName.value,
      blocks: r.blocks,
      changesBy: r.author,
      comments,
      publishLabel: r.status === 'waiting' ? 'Send review…' : 'Review sent',
      onPublish: r.status === 'waiting' ? openSend : undefined,
    }
  } else {
    // You asked: their comments beside your edit; reply, change it, publish.
    reviewSession.value = {
      role: 'author',
      you: displayName.value,
      blocks: r.blocks,
      changesBy: 'You',
      comments,
      onPublished: () => markPublished(r.id),
    }
  }
}
// Before the editor mounts: it applies the changes and shows the comments on open.
startSession()

// The author's replies are kept with the review.
watch(
  () => reviewSession.value?.comments,
  (comments) => {
    const r = request.value
    if (comments && r?.direction === 'sent' && r.review) saveComments(r.id, comments)
  },
  { deep: true },
)

function openSend() {
  verdict.value = reviewSession.value?.comments.length ? 'changes' : 'good'
  note.value = ''
  sendOpen.value = true
}
function confirmSend() {
  const r = request.value
  const session = reviewSession.value
  if (!r || !session) return
  sendOpen.value = false
  sendReview(r.id, { verdict: verdict.value, note: note.value.trim(), comments: session.comments })
  // Nothing more to send: the comments stay, read only.
  reviewSession.value = { ...session, publishLabel: 'Review sent', onPublish: undefined }
  toast.value = `Review sent to ${r.author.split(' ')[0]}.`
}
const backToContributions = () =>
  router.push({ path: '/contributions', query: preservedQueryFromLocationQuery(route.query) })
/** "1 change" / "Change 2 of 3", for the banner's way to the author's changes. */
const changeCount = computed(() => reviewChanges.value.count)
const changeLabel = computed(() => {
  const { count, current } = reviewChanges.value
  if (count < 2) return count === 1 ? '1 change' : ''
  return current >= 0 ? `Change ${current + 1} of ${count}` : `${count} changes`
})
const goToChange = (step: number) => {
  const { count, current } = reviewChanges.value
  if (!count) return
  goToReviewChange.value?.(Math.min(count - 1, Math.max(0, current < 0 ? 0 : current + step)))
}
const verdictLabel = (v: 'good' | 'changes') => (v === 'good' ? 'Ready to publish' : 'Suggests changes')

/* In this prototype "Publish changes" asks for a second opinion first; Back goes to the save dialog. */
onMounted(() => {
  // Publishing after a review goes straight to the save dialog.
  secondOpinionFirst.value = request.value?.direction !== 'sent'
  secondOpinionHandler.value = (diff, s) => {
    blocks.value = diff
    summary.value = s
    dialogOpen.value = true
  }
})
onBeforeUnmount(() => {
  reviewSession.value = null
  secondOpinionFirst.value = false
  secondOpinionHandler.value = null
})

function onBack() {
  dialogOpen.value = false
  openSaveDialog.value?.()
}

function onSent(to: SentTo) {
  dialogOpen.value = false
  // Shows on Contributions as waiting for a second opinion.
  addSentRequest({
    article: resolvedTitle.value || article.value || 'Article',
    author: displayName.value,
    reviewer: to.reviewer,
    reviewerName: to.reviewerName,
    summary: summary.value,
    message: to.message,
    blocks: blocks.value,
  })
  toast.value =
    to.who === 'someone'
      ? 'Link ready. Your changes are saved as a draft until you publish them.'
      : `Sent to ${to.reviewer}. You'll get a notification when they reply. Nothing is published yet.`
}

function onTitleResolved(title: string) {
  resolvedTitle.value = title
  if (title?.trim()) setWikiPageTitle(title)
}
</script>

<template>
  <ChromeWrapper
    :show-footer="!(isMobile && editing)"
    :saved-pages-route="SAVED_PAGES_TEMPLATE_PATH"
  >
    <template
      v-if="isMobile && editing"
      #header
    >
      <span />
    </template>

    <!-- Why you're here: who asked, or who reviewed -->
    <div
      v-if="request && !(isMobile && editing)"
      class="so-banner"
    >
      <span
        class="so-banner__avatar"
        aria-hidden="true"
      >{{ initial(request.direction === 'received' ? request.author : request.reviewerName) }}</span>
      <div class="so-banner__body">
        <template v-if="request.direction === 'received'">
          <p class="so-banner__title">
            <strong>{{ request.author }}</strong> asked for your opinion on their edit to
            <strong>{{ request.article }}</strong>.
          </p>
          <p
            v-if="request.status === 'waiting'"
            class="so-banner__text"
          >
            You're reviewing it because {{ request.author.split(' ')[0] }} asked you. You only need
            to read what they changed: it's highlighted in green. Select any words to leave a
            comment, then send your review. Nothing you do here changes the article.
          </p>
          <p
            v-else
            class="so-banner__text"
          >
            You sent your review. {{ request.author.split(' ')[0] }} will decide what to change
            before publishing.
            <CdxButton
              weight="quiet"
              action="progressive"
              size="small"
              @click="backToContributions"
            >
              Back to your contributions
            </CdxButton>
          </p>
        </template>
        <template v-else-if="request.review">
          <p class="so-banner__title">
            <strong>{{ request.reviewerName }}</strong> reviewed your edit.
            <CdxInfoChip :status="request.review.verdict === 'good' ? 'success' : 'notice'">
              {{ verdictLabel(request.review.verdict) }}
            </CdxInfoChip>
          </p>
          <p class="so-banner__text">
            <template v-if="request.review.note">
              “{{ request.review.note }}”
            </template>
            Their comments are beside the article. Reply, change what you need, then publish.
          </p>
        </template>
        <template v-else>
          <p class="so-banner__title">
            Waiting for {{ request.reviewer }}.
          </p>
          <p class="so-banner__text">
            Nothing is published yet. You'll get a notification when they reply.
          </p>
        </template>
      </div>
      <div
        v-if="changeCount && request.status !== 'published'"
        class="so-banner__changes"
      >
        <span class="so-banner__changes-label">{{ changeLabel }}</span>
        <template v-if="changeCount > 1">
          <CdxButton
            size="small"
            aria-label="Previous change"
            :disabled="reviewChanges.current <= 0"
            @click="goToChange(-1)"
          >
            <CdxIcon :icon="cdxIconPrevious" />
          </CdxButton>
          <CdxButton
            size="small"
            aria-label="Next change"
            :disabled="reviewChanges.current >= changeCount - 1"
            @click="goToChange(1)"
          >
            <CdxIcon :icon="cdxIconNext" />
          </CdxButton>
        </template>
        <CdxButton
          v-else
          size="small"
          @click="goToChange(0)"
        >
          {{ request.direction === 'received' ? 'Go to their change' : 'Go to your change' }}
        </CdxButton>
      </div>
    </div>

    <ArticleLive
      v-model:editing="editing"
      editable
      start-in-edit-mode
      :read-route="ARTICLE_TEMPLATE_PATH"
      :wiki-link-route="ARTICLE_TEMPLATE_PATH"
      :saved-pages-route="SAVED_PAGES_TEMPLATE_PATH"
      :article="article"
      @title-resolved="onTitleResolved"
    />

    <SecondOpinionDialog
      :open="dialogOpen"
      :mobile="isMobile"
      :article="resolvedTitle || article || 'Article'"
      :author="displayName"
      :summary="summary"
      :blocks="blocks"
      @close="dialogOpen = false"
      @back="onBack"
      @sent="onSent"
    />

    <CdxDialog
      v-model:open="sendOpen"
      title="Send review"
      :use-close-button="true"
      :primary-action="{ label: 'Send review', actionType: 'progressive' }"
      :default-action="{ label: 'Cancel' }"
      @primary="confirmSend"
      @default="sendOpen = false"
    >
      <CdxField is-fieldset>
        <template #label>
          What do you think?
        </template>
        <CdxRadio
          v-model="verdict"
          name="so-verdict"
          input-value="good"
        >
          It's ready to publish
        </CdxRadio>
        <CdxRadio
          v-model="verdict"
          name="so-verdict"
          input-value="changes"
        >
          It needs some changes first
        </CdxRadio>
      </CdxField>
      <CdxField :optional="true">
        <template #label>
          Note for {{ request?.author.split(' ')[0] }}
        </template>
        <CdxTextArea
          v-model="note"
          placeholder="For example: nice addition, thanks for asking."
        />
      </CdxField>
      <p class="so-send-count">
        <small>
          {{ reviewSession?.comments.length ?? 0 }}
          {{ reviewSession?.comments.length === 1 ? 'comment' : 'comments' }} in the article will
          be sent too.
        </small>
      </p>
    </CdxDialog>

    <CdxToast
      v-if="toast"
      :key="toast"
      type="success"
      auto-dismiss
      @user-dismissed="toast = null"
      @auto-dismissed="toast = null"
    >
      {{ toast }}
    </CdxToast>
  </ChromeWrapper>
</template>

<style scoped>
.so-banner {
  display: flex;
  gap: var(--spacing-75);
  margin-bottom: var(--spacing-100);
  padding: var(--spacing-75) var(--spacing-100);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-option-pink);
  border-radius: var(--border-radius-base);
  background: var(--background-color-option-pink);
}
.so-banner__avatar {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--size-200);
  height: var(--size-200);
  border-radius: var(--border-radius-circle);
  background: var(--background-color-inverted);
  color: var(--color-inverted);
  font-weight: var(--font-weight-bold);
}
.so-banner__body {
  flex: 1;
  min-width: 0;
}
.so-banner__changes {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--spacing-50);
  align-self: center;
}
.so-banner__changes-label {
  color: var(--color-subtle);
  white-space: nowrap;
}
.so-banner__title,
.so-banner__text {
  margin: 0;
}
.so-banner__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-25) var(--spacing-50);
}
.so-banner__text {
  margin-top: var(--spacing-25);
  color: var(--color-subtle);
}
.so-send-count {
  margin-bottom: 0;
  color: var(--color-subtle);
}
</style>
