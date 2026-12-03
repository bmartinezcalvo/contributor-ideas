<script setup lang="ts">
/**
 * A second opinion on an edit that isn't published yet.
 *
 * - Reviewer (someone asked you): the banner says who asked and why, each
 *   changed paragraph can take comments (cards beside it, like the editor's
 *   suggestions, with your avatar), and "Send review" answers with a verdict.
 * - Author (you asked): waiting for them, or their comments beside your
 *   paragraphs with their avatar, then publish or edit again.
 *
 * `?id=` opens a request from this browser's store (Contributions links here);
 * `?d=` a shared link (anyone, no account); neither shows an example.
 */
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CdxButton,
  CdxDialog,
  CdxField,
  CdxIcon,
  CdxInfoChip,
  CdxMessage,
  CdxRadio,
  CdxTextArea,
} from '@wikimedia/codex'
import {
  cdxIconCheck,
  cdxIconClock,
  cdxIconEdit,
  cdxIconSpeechBubble,
  cdxIconSpeechBubbleAdd,
  cdxIconTrash,
} from '@wikimedia/codex-icons'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import { preservedQueryFromLocationQuery } from '@/appearance'
import { globalSkin } from '@/theme'
import { decodeDraft, EXAMPLE_DRAFT, wordDiff } from '../draft'
import {
  findRequest,
  initial,
  markPublished,
  sendReview,
  simulateReply,
  type ReviewComment,
  type SecondOpinionRequest,
} from '../secondOpinionStore'

const isMobile = computed(() => globalSkin.value === 'mobile')
const route = useRoute()
const router = useRouter()

/* ---- What's being reviewed ---- */
const storedId = typeof route.query.id === 'string' ? route.query.id : null
const stored = computed<SecondOpinionRequest | undefined>(() =>
  storedId ? findRequest(storedId) : undefined,
)
/** A shared link or the example: reviewed by whoever opens it, kept on this page only. */
const linked = (() => {
  const d = typeof route.query.d === 'string' ? decodeDraft(route.query.d) : null
  const draft = d ?? EXAMPLE_DRAFT
  return {
    article: draft.article,
    author: draft.author,
    summary: draft.summary,
    message: draft.message,
    blocks: draft.blocks,
  }
})()

const request = computed(() => stored.value ?? null)
const article = computed(() => request.value?.article ?? linked.article)
const author = computed(() => request.value?.author ?? linked.author)
const summary = computed(() => request.value?.summary ?? linked.summary)
const message = computed(() => request.value?.message ?? linked.message)
const blocks = computed(() => request.value?.blocks ?? linked.blocks)
const diffs = computed(() => blocks.value.map((b) => wordDiff(b.before, b.after)))
const authorFirstName = computed(() => author.value.split(' ')[0])

/** Author: you asked. Reviewer: someone asked you (or opened a shared link). */
const role = computed<'author' | 'reviewer'>(() =>
  request.value?.direction === 'sent' ? 'author' : 'reviewer',
)

/* ---- Reviewer: comments and the review ---- */
const YOU = 'You'
const draftComments = ref<ReviewComment[]>([])
const composing = ref<number | null>(null)
const composeText = ref('')
const sentLocally = ref(false)

const reviewSent = computed(
  () => sentLocally.value || (role.value === 'reviewer' && request.value?.status === 'reviewed'),
)

/** Comments shown beside each paragraph: yours while reviewing, theirs once reviewed. */
const comments = computed<ReviewComment[]>(() => {
  if (role.value === 'reviewer' && !request.value?.review) return draftComments.value
  return request.value?.review?.comments ?? draftComments.value
})
const commentsFor = (block: number) => comments.value.filter((c) => (c.block ?? 0) === block)

function startComment(block: number) {
  composing.value = block
  composeText.value = ''
}
function addComment() {
  if (composing.value === null || !composeText.value.trim()) return
  draftComments.value = [
    ...draftComments.value,
    {
      id: `c-${Date.now().toString(36)}`,
      block: composing.value,
      author: YOU,
      text: composeText.value.trim(),
      quote: '',
      replies: [],
    },
  ]
  composing.value = null
}
function removeComment(id: string) {
  draftComments.value = draftComments.value.filter((c) => c.id !== id)
}

const canComment = computed(() => role.value === 'reviewer' && !reviewSent.value)

const sendOpen = ref(false)
const verdict = ref<'good' | 'changes'>('good')
const note = ref('')

function openSend() {
  verdict.value = draftComments.value.length ? 'changes' : 'good'
  sendOpen.value = true
}
function confirmSend() {
  sendOpen.value = false
  if (request.value) {
    sendReview(request.value.id, {
      verdict: verdict.value,
      note: note.value.trim(),
      // Stored under your name, so the author sees who said it.
      comments: draftComments.value.map((c) => ({ ...c, author: 'Lucía Reads' })),
    })
  }
  sentLocally.value = true
}

/* ---- Author: publish, edit again ---- */
const published = computed(() => request.value?.status === 'published')
function publishNow() {
  if (request.value) markPublished(request.value.id)
}
function editAgain() {
  void router.push({
    path: '/second-opinion',
    query: { ...preservedQueryFromLocationQuery(route.query), title: article.value },
  })
}
function backToContributions() {
  void router.push({ path: '/contributions', query: preservedQueryFromLocationQuery(route.query) })
}

const reviewerName = computed(() => request.value?.reviewerName ?? '')
const verdictLabel = (v: 'good' | 'changes') =>
  v === 'good' ? 'Ready to publish' : 'Suggests changes'
</script>

<template>
  <ChromeWrapper :last-edited-notice="false">
    <SpecialPageWrapper
      title="Second opinion"
      class="so-review"
      :data-skin="isMobile ? 'mobile' : 'desktop'"
    >
      <!-- Why you're here -->
      <div
        v-if="role === 'reviewer'"
        class="so-review__banner"
      >
        <span
          class="so-avatar"
          aria-hidden="true"
        >{{ initial(author) }}</span>
        <div>
          <p class="so-review__banner-title">
            <strong>{{ author }}</strong> asked for your opinion on their edit to
            <strong>{{ article }}</strong> before publishing it.
          </p>
          <p
            v-if="reviewSent"
            class="so-review__banner-text"
          >
            You reviewed it because {{ authorFirstName }} asked you. Your review is below.
          </p>
          <p
            v-else
            class="so-review__banner-text"
          >
            You're reviewing it because {{ authorFirstName }} asked you. Leave comments beside
            the paragraphs, then send your review. Nothing you do here changes the article.
          </p>
          <blockquote
            v-if="message"
            class="so-review__message"
          >
            “{{ message }}”
          </blockquote>
        </div>
      </div>

      <div
        v-else-if="request?.status === 'waiting'"
        class="so-review__banner"
      >
        <CdxIcon
          :icon="cdxIconClock"
          class="so-review__banner-icon"
        />
        <div>
          <p class="so-review__banner-title">
            Waiting for {{ request.reviewer }}.
          </p>
          <p class="so-review__banner-text">
            Nothing is published yet. You'll get a notification when they reply.
          </p>
        </div>
      </div>

      <div
        v-else-if="request?.review"
        class="so-review__banner"
      >
        <span
          class="so-avatar"
          aria-hidden="true"
        >{{ initial(reviewerName) }}</span>
        <div>
          <p class="so-review__banner-title">
            <strong>{{ reviewerName }}</strong> reviewed your edit to <strong>{{ article }}</strong>.
            <CdxInfoChip
              :status="request.review.verdict === 'good' ? 'success' : 'notice'"
              class="so-review__verdict"
            >
              {{ verdictLabel(request.review.verdict) }}
            </CdxInfoChip>
          </p>
          <blockquote
            v-if="request.review.note"
            class="so-review__message"
          >
            “{{ request.review.note }}”
          </blockquote>
        </div>
      </div>

      <!-- The draft, with comments beside each paragraph -->
      <h2 class="so-review__h">
        {{ article }}
        <CdxInfoChip
          :icon="published ? cdxIconCheck : cdxIconEdit"
          :status="published ? 'success' : 'notice'"
        >
          {{ published ? 'Published' : 'Draft, not published' }}
        </CdxInfoChip>
      </h2>
      <p
        v-if="summary"
        class="so-review__summary"
      >
        <small>Summary: {{ summary }}</small>
      </p>

      <div class="so-review__doc">
        <div
          v-for="(parts, i) in diffs"
          :key="i"
          class="so-review__row"
        >
          <p
            class="so-review__para"
            :class="{ 'so-review__para--commented': commentsFor(i).length }"
          >
            <template
              v-for="(part, k) in parts"
              :key="k"
            >
              <ins v-if="part.type === 'ins'">{{ part.text }}</ins>
              <del v-else-if="part.type === 'del'">{{ part.text }}</del>
              <template v-else>
                {{ part.text }}
              </template>
            </template>
          </p>

          <div class="so-review__rail">
            <article
              v-for="c in commentsFor(i)"
              :key="c.id"
              class="so-comment"
            >
              <header class="so-comment__head">
                <span
                  class="so-avatar so-avatar--small"
                  aria-hidden="true"
                >{{ initial(c.author) }}</span>
                <strong class="so-comment__author">{{ c.author }}</strong>
                <CdxIcon
                  :icon="cdxIconSpeechBubble"
                  size="small"
                  class="so-comment__icon"
                />
                <CdxButton
                  v-if="canComment"
                  class="so-comment__delete"
                  weight="quiet"
                  size="small"
                  aria-label="Delete comment"
                  @click="removeComment(c.id)"
                >
                  <CdxIcon :icon="cdxIconTrash" />
                </CdxButton>
              </header>
              <p class="so-comment__text">
                {{ c.text }}
              </p>
            </article>

            <div
              v-if="canComment && composing === i"
              class="so-comment so-comment--compose"
            >
              <CdxField>
                <template #label>
                  Comment for {{ authorFirstName }}
                </template>
                <CdxTextArea
                  v-model="composeText"
                  autosize
                  placeholder="For example: add the year the source was published."
                />
              </CdxField>
              <div class="so-comment__actions">
                <CdxButton
                  action="progressive"
                  weight="primary"
                  size="small"
                  :disabled="!composeText.trim()"
                  @click="addComment"
                >
                  Comment
                </CdxButton>
                <CdxButton
                  weight="quiet"
                  size="small"
                  @click="composing = null"
                >
                  Cancel
                </CdxButton>
              </div>
            </div>
            <CdxButton
              v-else-if="canComment"
              weight="quiet"
              action="progressive"
              size="small"
              @click="startComment(i)"
            >
              <CdxIcon :icon="cdxIconSpeechBubbleAdd" /> Add a comment
            </CdxButton>
          </div>
        </div>
      </div>

      <!-- Reviewer: send the review -->
      <template v-if="role === 'reviewer'">
        <div
          v-if="!reviewSent"
          class="so-review__bar"
        >
          <span class="so-review__bar-text">
            {{ draftComments.length }}
            {{ draftComments.length === 1 ? 'comment' : 'comments' }}
          </span>
          <CdxButton
            action="progressive"
            weight="primary"
            @click="openSend"
          >
            Send review
          </CdxButton>
        </div>

        <template v-else>
          <CdxMessage
            type="success"
            class="so-review__done"
          >
            Review sent to {{ authorFirstName }}. They'll decide what to change before publishing.
          </CdxMessage>
          <div
            v-if="request"
            class="so-review__actions"
          >
            <CdxButton @click="backToContributions">
              Back to your contributions
            </CdxButton>
          </div>
          <div
            v-else
            class="so-review__join"
          >
            <h3 class="so-review__h3">
              You just helped improve Wikipedia
            </h3>
            <p>
              Reviewing an edit is how many editors start. If you enjoyed it, you can make your own
              edits too.
            </p>
            <div class="so-review__actions">
              <CdxButton
                action="progressive"
                weight="primary"
              >
                Create an account
              </CdxButton>
              <CdxButton weight="quiet">
                Maybe later
              </CdxButton>
            </div>
          </div>
        </template>
      </template>

      <!-- Author: what to do next -->
      <template v-else>
        <CdxMessage
          v-if="published"
          type="success"
          class="so-review__done"
        >
          Published. Your edit is now live in the article.
        </CdxMessage>
        <div
          v-else
          class="so-review__actions"
        >
          <CdxButton
            action="progressive"
            weight="primary"
            @click="publishNow"
          >
            Publish now
          </CdxButton>
          <CdxButton @click="editAgain">
            <CdxIcon :icon="cdxIconEdit" /> Edit again
          </CdxButton>
          <CdxButton
            v-if="request?.status === 'waiting'"
            weight="quiet"
            @click="simulateReply(request.id)"
          >
            Simulate a reply (prototype)
          </CdxButton>
        </div>
      </template>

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
            Note for {{ authorFirstName }}
          </template>
          <CdxTextArea
            v-model="note"
            placeholder="For example: nice addition, thanks for asking."
          />
        </CdxField>
        <p class="so-review__send-count">
          <small>
            {{ draftComments.length }}
            {{ draftComments.length === 1 ? 'comment' : 'comments' }} on paragraphs will be sent
            too.
          </small>
        </p>
      </CdxDialog>
    </SpecialPageWrapper>
  </ChromeWrapper>
</template>

<style scoped>
.so-review[data-skin='desktop'] {
  max-width: calc(984px + 2 * var(--spacing-150));
}
.so-review[data-skin='mobile'] {
  padding-inline: var(--spacing-100);
}
.so-review__banner {
  display: flex;
  gap: var(--spacing-75);
  padding: var(--spacing-100);
  border-radius: var(--border-radius-base);
  background: var(--background-color-progressive-subtle);
}
.so-review__banner-icon {
  flex-shrink: 0;
  color: var(--color-progressive);
}
.so-review__banner-title,
.so-review__banner-text {
  margin: 0;
}
.so-review__banner-text {
  margin-top: var(--spacing-25);
  color: var(--color-subtle);
}
.so-review__verdict {
  margin-inline-start: var(--spacing-25);
}
.so-review__message {
  margin: var(--spacing-50) 0 0;
}

/* Initials avatar, like the mentor module's */
.so-avatar {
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
.so-avatar--small {
  width: var(--size-150);
  height: var(--size-150);
  font-size: var(--font-size-small);
}

/* Codex Heading 3 */
.so-review__h {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-50);
  margin: var(--spacing-150) 0 var(--spacing-25);
  padding: 0;
  border: 0;
  font-family: var(--font-family-base);
  font-size: var(--font-size-x-large);
  font-weight: var(--font-weight-bold);
  line-height: var(--line-height-x-large);
}
/* Codex Heading 4 */
.so-review__h3 {
  margin: 0 0 var(--spacing-50);
  font-family: var(--font-family-base);
  font-size: var(--font-size-large);
  font-weight: var(--font-weight-bold);
  line-height: var(--line-height-large);
}
.so-review__summary {
  margin: 0 0 var(--spacing-75);
  color: var(--color-subtle);
}

/* Paragraph | its comments, like the editor's suggestion rail */
.so-review__doc {
  border-top: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
}
.so-review__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 18rem);
  gap: var(--spacing-150);
  padding: var(--spacing-100) 0;
  border-bottom: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
}
.so-review[data-skin='mobile'] .so-review__row {
  grid-template-columns: minmax(0, 1fr);
  gap: var(--spacing-75);
}
.so-review__para {
  margin: 0;
  padding-inline-start: var(--spacing-75);
  border-inline-start: var(--border-width-thick) var(--border-style-base) transparent;
  font-family: var(--font-family-serif, inherit);
}
.so-review__para--commented {
  border-inline-start-color: var(--border-color-progressive);
}
.so-review__para ins {
  background: var(--background-color-success-subtle);
  text-decoration: none;
}
.so-review__para del {
  background: var(--background-color-error-subtle);
}
.so-review__rail {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--spacing-50);
}

.so-comment {
  box-sizing: border-box;
  width: 100%;
  padding: var(--spacing-75);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
  background: var(--background-color-base);
  box-shadow: var(--box-shadow-small);
}
.so-comment__head {
  display: flex;
  align-items: center;
  gap: var(--spacing-50);
}
.so-comment__author {
  flex: 1;
  min-width: 0;
}
.so-comment__icon {
  color: var(--color-progressive);
}
.so-comment__delete {
  margin-inline-start: auto;
}
.so-comment__text {
  margin: var(--spacing-50) 0 0;
}
.so-comment__actions {
  display: flex;
  gap: var(--spacing-50);
  margin-top: var(--spacing-50);
}

/* Reviewer's send bar, at the bottom of the screen while reviewing */
.so-review__bar {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--spacing-100);
  margin-top: var(--spacing-100);
  padding: var(--spacing-75) 0;
  border-top: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  background: var(--background-color-base);
}
.so-review__bar-text {
  color: var(--color-subtle);
}
.so-review__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-50);
  margin-top: var(--spacing-100);
}
.so-review__done {
  margin-top: var(--spacing-150);
}
.so-review__join {
  margin-top: var(--spacing-100);
  padding: var(--spacing-100);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
}
.so-review__send-count {
  margin-bottom: 0;
  color: var(--color-subtle);
}
</style>
