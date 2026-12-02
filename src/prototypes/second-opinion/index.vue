<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CdxToast } from '@wikimedia/codex'
import { cdxIconSpeechBubbles } from '@wikimedia/codex-icons'

import ArticleLive from '@/components/article/ArticleLive.vue'
import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import {
  secondOpinionHandler,
  type SecondOpinionBlock,
} from '@/components/visual-editor/secondOpinion'
import { useConfig } from '@/composables/useConfig'
import { useWikiPageTitleQuery } from '@/composables/useWikiPageTitleQuery'
import { ARTICLE_TEMPLATE_PATH, SAVED_PAGES_TEMPLATE_PATH } from '@/composables/webTemplatePaths'
import { globalSkin } from '@/theme'
import SecondOpinionDialog from './SecondOpinionDialog.vue'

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

onMounted(() => {
  secondOpinionHandler.value = (diff, s) => {
    blocks.value = diff
    summary.value = s
    dialogOpen.value = true
  }
})
onBeforeUnmount(() => {
  secondOpinionHandler.value = null
})

function onSent(to: string) {
  dialogOpen.value = false
  toast.value =
    to === 'someone'
      ? 'Link ready. Your changes are saved as a draft until you publish them.'
      : `Sent to ${to}. You'll get a notification when they reply. Nothing is published yet.`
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
      @sent="onSent"
    />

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
