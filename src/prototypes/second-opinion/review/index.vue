<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { CdxButton, CdxField, CdxIcon, CdxMessage, CdxTextArea } from '@wikimedia/codex'
import { cdxIconCheck, cdxIconEdit, cdxIconSpeechBubbles } from '@wikimedia/codex-icons'

import ChromeWrapper from '@/components/chrome/ChromeWrapper.vue'
import SpecialPageWrapper from '@/components/SpecialPageWrapper.vue'
import { globalSkin } from '@/theme'
import { decodeDraft, EXAMPLE_DRAFT, wordDiff } from '../draft'

const isMobile = computed(() => globalSkin.value === 'mobile')
const route = useRoute()
const draft = computed(() => {
  const d = typeof route.query.d === 'string' ? decodeDraft(route.query.d) : null
  return d ?? EXAMPLE_DRAFT
})
const firstName = computed(() => draft.value.author.split(' ')[0])
const diffs = computed(() => draft.value.blocks.map((b) => wordDiff(b.before, b.after)))

type Mode = 'idle' | 'comment' | 'suggest' | 'done'
const mode = ref<Mode>('idle')
const comment = ref('')
const suggestions = ref<string[]>([])
const verdict = ref<'good' | 'changes' | null>(null)

function startSuggest() {
  suggestions.value = draft.value.blocks.map((b) => b.after)
  mode.value = 'suggest'
}
function looksGood() {
  verdict.value = 'good'
  mode.value = 'done'
}
function send() {
  verdict.value = 'changes'
  mode.value = 'done'
}
</script>

<template>
  <ChromeWrapper :last-edited-notice="false">
    <SpecialPageWrapper
      title="Second opinion"
      class="so-review"
      :data-skin="isMobile ? 'mobile' : 'desktop'"
    >
      <div class="so-review__ask">
        <CdxIcon
          :icon="cdxIconSpeechBubbles"
          class="so-review__ask-icon"
        />
        <div>
          <p class="so-review__ask-title">
            <strong>{{ draft.author }}</strong> would like your opinion on an edit to
            <strong>{{ draft.article }}</strong> before publishing it.
          </p>
          <blockquote
            v-if="draft.message"
            class="so-review__message"
          >
            “{{ draft.message }}”
          </blockquote>
        </div>
      </div>

      <h2 class="so-review__h">
        Their changes
      </h2>
      <p
        v-if="draft.summary"
        class="so-review__summary"
      >
        <small>Summary: {{ draft.summary }}</small>
      </p>
      <div class="so-review__diff">
        <template v-if="mode !== 'suggest'">
          <p
            v-for="(parts, i) in diffs"
            :key="i"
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
        </template>
        <template v-else>
          <CdxField
            v-for="(_, i) in suggestions"
            :key="i"
          >
            <template #label>
              Your suggested wording
            </template>
            <CdxTextArea
              v-model="suggestions[i]"
              autosize
            />
          </CdxField>
        </template>
      </div>

      <template v-if="mode === 'done'">
        <CdxMessage
          type="success"
          class="so-review__done"
        >
          Sent to {{ firstName }}.
          {{
            verdict === 'good'
              ? 'They can now publish with more confidence.'
              : "They'll decide what to keep before publishing."
          }}
        </CdxMessage>
        <div class="so-review__join">
          <h3 class="so-review__h">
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

      <template v-else>
        <CdxField
          v-if="mode !== 'idle'"
          class="so-review__comment"
        >
          <template #label>
            Comment for {{ firstName }}
          </template>
          <CdxTextArea
            v-model="comment"
            placeholder="For example: the source is fine, but add the year it was published."
          />
        </CdxField>

        <div class="so-review__actions">
          <template v-if="mode === 'idle'">
            <CdxButton
              action="progressive"
              weight="primary"
              @click="looksGood"
            >
              <CdxIcon :icon="cdxIconCheck" /> Looks good
            </CdxButton>
            <CdxButton @click="mode = 'comment'">
              <CdxIcon :icon="cdxIconSpeechBubbles" /> Comment
            </CdxButton>
            <CdxButton
              v-if="draft.canSuggest"
              @click="startSuggest"
            >
              <CdxIcon :icon="cdxIconEdit" /> Suggest changes
            </CdxButton>
          </template>
          <template v-else>
            <CdxButton
              action="progressive"
              weight="primary"
              :disabled="mode === 'comment' && !comment.trim()"
              @click="send"
            >
              Send to {{ firstName }}
            </CdxButton>
            <CdxButton
              weight="quiet"
              @click="mode = 'idle'"
            >
              Cancel
            </CdxButton>
          </template>
        </div>

        <p class="so-review__note">
          <small>You don't need an account. Nothing you do here changes the article:
            {{ firstName }} decides what to publish.</small>
        </p>
      </template>
    </SpecialPageWrapper>
  </ChromeWrapper>
</template>

<style scoped>
.so-review[data-skin='desktop'] {
  max-width: calc(760px + 2 * var(--spacing-150));
}
.so-review[data-skin='mobile'] {
  padding-inline: var(--spacing-100);
}
.so-review__ask {
  display: flex;
  gap: var(--spacing-75);
  padding: var(--spacing-100);
  border-radius: var(--border-radius-base);
  background: var(--background-color-progressive-subtle);
}
.so-review__ask-icon {
  flex-shrink: 0;
  color: var(--color-progressive);
}
.so-review__ask-title {
  margin: 0;
}
.so-review__message {
  margin: var(--spacing-50) 0 0;
}
/* Codex Heading 4 */
.so-review__h {
  margin: var(--spacing-150) 0 var(--spacing-50);
  font-family: var(--font-family-base);
  font-size: var(--font-size-large);
  font-weight: var(--font-weight-bold);
  line-height: var(--line-height-large);
}
.so-review__summary {
  margin: 0 0 var(--spacing-50);
  color: var(--color-subtle);
}
.so-review__diff {
  padding: var(--spacing-100);
  border: var(--border-width-base) var(--border-style-base) var(--border-color-subtle);
  border-radius: var(--border-radius-base);
}
.so-review__diff p {
  margin: 0;
}
.so-review__diff p + p {
  margin-top: var(--spacing-75);
}
.so-review__diff ins {
  background: var(--background-color-success-subtle);
  text-decoration: none;
}
.so-review__diff del {
  background: var(--background-color-error-subtle);
}
.so-review__comment {
  margin-top: var(--spacing-100);
}
.so-review__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-50);
  margin-top: var(--spacing-100);
}
.so-review__note {
  color: var(--color-subtle);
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
.so-review__join .so-review__h {
  margin-top: 0;
}
</style>
