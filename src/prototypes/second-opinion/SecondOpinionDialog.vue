<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  CdxButton,
  CdxDialog,
  CdxField,
  CdxIcon,
  CdxRadio,
  CdxTextArea,
  CdxTextInput,
} from '@wikimedia/codex'
import {
  cdxIconArrowPrevious,
  cdxIconClose,
  cdxIconCopy,
  cdxIconLink,
  cdxIconShare,
} from '@wikimedia/codex-icons'

import { encodeDraft, type SharedDraft } from './draft'
import { MENTOR_NAME } from './secondOpinionStore'

const props = defineProps<{
  open: boolean
  mobile: boolean
  article: string
  author: string
  summary: string
  blocks: { before: string; after: string }[]
}>()

export interface SentTo {
  who: 'mentor' | 'volunteer' | 'someone'
  /** How the author describes them: "your mentor, Samwalton9". */
  reviewer: string
  /** Name alone, for avatars. */
  reviewerName: string
  message: string
}

const emit = defineEmits<{
  close: []
  /** Back to the save dialog. */
  back: []
  sent: [to: SentTo]
}>()

type Who = 'mentor' | 'volunteer' | 'someone'
const who = ref<Who>('mentor')
const message = ref('')
const step = ref<'form' | 'link'>('form')
const copied = ref(false)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    step.value = 'form'
    copied.value = false
  },
)

const MENTOR = MENTOR_NAME

const router = useRouter()
const link = computed(() => {
  const draft: SharedDraft = {
    article: props.article,
    author: props.author,
    summary: props.summary,
    message: message.value.trim(),
    canSuggest: true,
    blocks: props.blocks,
  }
  const href = router.resolve({
    path: '/second-opinion/review',
    query: { d: encodeDraft(draft) },
  }).href
  return new URL(href, window.location.href).toString()
})

const shareText = computed(
  () =>
    `Could you look at my edit to "${props.article}" on Wikipedia before I publish it? ${link.value}`,
)
const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(shareText.value)}`)
const canNativeShare = typeof navigator !== 'undefined' && 'share' in navigator

async function copy() {
  await navigator.clipboard?.writeText(link.value)
  copied.value = true
}
function nativeShare() {
  navigator.share?.({
    title: `Second opinion: ${props.article}`,
    text: shareText.value,
    url: link.value,
  })
}

const primaryLabel = computed(() => (who.value === 'someone' ? 'Create link' : 'Send'))

function sentTo(): SentTo {
  const text = message.value.trim()
  if (who.value === 'mentor')
    return { who: 'mentor', reviewer: `your mentor, ${MENTOR}`, reviewerName: MENTOR, message: text }
  if (who.value === 'volunteer')
    return {
      who: 'volunteer',
      reviewer: 'an experienced volunteer',
      reviewerName: 'A volunteer',
      message: text,
    }
  return {
    who: 'someone',
    reviewer: 'someone you shared a link with',
    reviewerName: 'Someone',
    message: text,
  }
}

function primary() {
  if (step.value === 'link') {
    emit('sent', sentTo())
    return
  }
  if (who.value === 'someone') {
    step.value = 'link'
    return
  }
  emit('sent', sentTo())
}

/** Back: from the link to the form, from the form to the save dialog. */
function back() {
  if (step.value === 'link') step.value = 'form'
  else emit('back')
}

const openModel = computed({
  get: () => props.open,
  set: (v: boolean) => {
    if (!v) emit('close')
  },
})
</script>

<template>
  <CdxDialog
    v-model:open="openModel"
    class="so-dialog"
    :class="{ 'so-dialog--mobile': mobile }"
    title="Ask for a second opinion"
    :primary-action="{ label: step === 'link' ? 'Done' : primaryLabel, actionType: 'progressive' }"
    :default-action="step === 'form' ? { label: 'Cancel' } : undefined"
    @primary="primary"
    @default="emit('close')"
  >
    <!-- Back to the save dialog, left of the title (as VE's process dialogs) -->
    <template #header>
      <div class="so-dialog__header">
        <CdxButton
          weight="quiet"
          aria-label="Back"
          @click="back"
        >
          <CdxIcon :icon="cdxIconArrowPrevious" />
        </CdxButton>
        <h2 class="so-dialog__title">
          Ask for a second opinion
        </h2>
        <CdxButton
          weight="quiet"
          aria-label="Close"
          @click="emit('close')"
        >
          <CdxIcon :icon="cdxIconClose" />
        </CdxButton>
      </div>
    </template>

    <template v-if="step === 'form'">
      <p class="so-dialog__lead">
        Someone can look at your changes before they go live. Nothing is published until you decide.
      </p>

      <CdxField is-fieldset>
        <template #label>
          Who should look at it?
        </template>
        <CdxRadio
          v-model="who"
          name="so-who"
          input-value="mentor"
        >
          Your mentor, {{ MENTOR }}
          <template #description>
            An experienced editor who helps newcomers. Usually replies within a day.
          </template>
        </CdxRadio>
        <CdxRadio
          v-model="who"
          name="so-who"
          input-value="volunteer"
        >
          Any experienced volunteer
          <template #description>
            Your draft joins a list that volunteers review.
          </template>
        </CdxRadio>
        <CdxRadio
          v-model="who"
          name="so-who"
          input-value="someone"
        >
          Someone you know
          <template #description>
            Share a link with anyone else.
          </template>
        </CdxRadio>
      </CdxField>



      <CdxField :optional="true">
        <template #label>
          What would you like them to check?
        </template>
        <CdxTextArea
          v-model="message"
          placeholder="For example: is my source good enough?"
        />
      </CdxField>
    </template>

    <template v-else>
      <p class="so-dialog__lead">
        Send this link to the person you'd like to ask. Anyone with the link can see your changes.
      </p>
      <div class="so-dialog__link">
        <CdxTextInput
          :model-value="link"
          readonly
          :start-icon="cdxIconLink"
          aria-label="Link to your draft"
        />
        <CdxButton @click="copy">
          <CdxIcon :icon="cdxIconCopy" /> {{ copied ? 'Copied' : 'Copy' }}
        </CdxButton>
      </div>
      <div class="so-dialog__share">
        <a
          class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled"
          :href="whatsappUrl"
          target="_blank"
          rel="noopener"
        >
          WhatsApp
        </a>
        <a
          class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled"
          :href="`mailto:?subject=${encodeURIComponent('Second opinion on my Wikipedia edit')}&body=${encodeURIComponent(shareText)}`"
        >
          Email
        </a>
        <CdxButton
          v-if="canNativeShare"
          @click="nativeShare"
        >
          <CdxIcon :icon="cdxIconShare" /> More
        </CdxButton>
      </div>
      <p class="so-dialog__note">
        <small>
          Want to see what they'll see?
          <a
            :href="link"
            target="_blank"
            rel="noopener"
          >Open the link</a>
        </small>
      </p>
    </template>
  </CdxDialog>
</template>

<style>
.so-dialog.cdx-dialog {
  max-width: min(560px, calc(100vw - 32px));
}
.so-dialog--mobile.cdx-dialog {
  max-width: 100vw;
  width: 100vw;
  max-height: 100%;
  height: 100%;
  border-radius: 0;
}
.so-dialog__lead {
  margin-top: 0;
}
.so-dialog__header {
  display: flex;
  align-items: center;
  gap: var(--spacing-50);
}
/* Codex Heading 3 (the dialog title's style) */
.so-dialog__title {
  flex: 1;
  margin: 0;
  padding: 0;
  border: 0;
  font-family: var(--font-family-base);
  font-size: var(--font-size-x-large);
  font-weight: var(--font-weight-bold);
  line-height: var(--line-height-x-large);
  color: var(--color-base);
}
.so-dialog__link {
  display: flex;
  gap: var(--spacing-50);
}
.so-dialog__link .cdx-text-input {
  flex: 1;
  min-width: 0;
}
.so-dialog__share {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-50);
  margin-top: var(--spacing-75);
}
.so-dialog__note {
  margin-bottom: 0;
  color: var(--color-subtle);
}
</style>
