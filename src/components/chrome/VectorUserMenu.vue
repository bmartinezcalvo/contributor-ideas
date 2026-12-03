<script setup lang="ts">
/**
 * Vector 2022's user menu (the avatar dropdown): Talk, Sandbox, Preferences,
 * Beta, Contributions, Translations, Uploaded media, Log out. Only
 * Contributions goes somewhere — the Contributions prototype. Sandbox is a red
 * link, as for a user who hasn't created one.
 *
 * Built like Codex's MenuButton from its parts (as HomeModuleMenu), opening
 * `bottom-end` so its right edge lines up with the avatar at the window's edge.
 */
import { ref, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CdxButton, CdxIcon, CdxMenu, useFloatingMenu } from '@wikimedia/codex'
import type { MenuItemData, MenuItemValue } from '@wikimedia/codex'
import {
  cdxIconDownTriangle,
  cdxIconImageGallery,
  cdxIconLabFlask,
  cdxIconLanguage,
  cdxIconLogOut,
  cdxIconSandbox,
  cdxIconSettings,
  cdxIconUserAvatar,
  cdxIconUserContributions,
  cdxIconUserTalk,
} from '@wikimedia/codex-icons'

import { preservedQueryFromLocationQuery } from '@/appearance/url-query'

const ITEMS: MenuItemData[] = [
  { value: 'talk', label: 'Talk', icon: cdxIconUserTalk },
  { value: 'sandbox', label: 'Sandbox', icon: cdxIconSandbox },
  { value: 'preferences', label: 'Preferences', icon: cdxIconSettings },
  { value: 'beta', label: 'Beta', icon: cdxIconLabFlask },
  { value: 'contributions', label: 'Contributions', icon: cdxIconUserContributions },
  { value: 'translations', label: 'Translations', icon: cdxIconLanguage },
  { value: 'uploads', label: 'Uploaded media', icon: cdxIconImageGallery },
  { value: 'logout', label: 'Log out', icon: cdxIconLogOut },
]

/** Pages that don't exist yet are red links. */
const RED_LINKS = new Set<MenuItemValue>(['sandbox'])

const route = useRoute()
const router = useRouter()

const button = ref<InstanceType<typeof CdxButton> | null>(null)
const menuRef = ref<InstanceType<typeof CdxMenu> | null>(null)
const expanded = ref(false)
const buttonId = useId()
const menuId = useId()

useFloatingMenu(button, menuRef, { useAvailableWidth: true, placement: 'bottom-end', offset: 4 })

const selected = ref<MenuItemValue | null>(null)
watch(selected, (value) => {
  if (value === null) return
  if (value === 'contributions') {
    void router.push({
      path: '/contributions',
      query: preservedQueryFromLocationQuery(route.query),
    })
  }
  selected.value = null
})

let keyboardActionHandled = false

function onKeydown(event: KeyboardEvent): void {
  if (!menuRef.value || event.key === ' ') return
  if (event.key === 'Enter') {
    const highlighted = menuRef.value.getHighlightedMenuItem()
    if (expanded.value && highlighted && menuRef.value.getHighlightedViaKeyboard()) {
      menuRef.value.delegateKeyNavigation(event)
    } else {
      event.preventDefault()
      expanded.value = !expanded.value
    }
    keyboardActionHandled = true
    return
  }
  menuRef.value.delegateKeyNavigation(event)
}

function onClick(): void {
  if (keyboardActionHandled) {
    keyboardActionHandled = false
    return
  }
  expanded.value = !expanded.value
}
</script>

<template>
  <div class="cdx-menu-button vector-user-menu">
    <CdxButton
      :id="buttonId"
      ref="button"
      weight="quiet"
      aria-label="Personal tools"
      aria-haspopup="menu"
      :aria-controls="menuId"
      :aria-expanded="expanded"
      @click="onClick"
      @blur="expanded = false"
      @keydown="onKeydown"
    >
      <CdxIcon :icon="cdxIconUserAvatar" />
      <CdxIcon
        class="vector-user-menu__caret"
        :icon="cdxIconDownTriangle"
        size="small"
      />
    </CdxButton>
    <div class="cdx-menu-button__menu-wrapper">
      <CdxMenu
        :id="menuId"
        ref="menuRef"
        v-model:selected="selected"
        v-model:expanded="expanded"
        class="cdx-menu-button__menu vector-user-menu__menu"
        :menu-items="ITEMS"
        role="menu"
        :aria-labelledby="buttonId"
      >
        <template #default="{ menuItem }">
          <span class="vector-user-menu__item">
            <CdxIcon :icon="menuItem.icon" />
            <span
              class="vector-user-menu__label"
              :class="{ 'vector-user-menu__label--new': RED_LINKS.has(menuItem.value) }"
            >{{ menuItem.label }}</span>
          </span>
        </template>
      </CdxMenu>
    </div>
  </div>
</template>

<style scoped>
.vector-user-menu {
  display: flex;
}

/* Vector's caret beside the avatar. */
.vector-user-menu__caret {
  margin-inline-start: var(--spacing-12);
}

/* CODEX+ CdxMenu: it takes the button's width; Vector's menu fits its longest label. */
.vector-user-menu__menu {
  min-width: var(--size-1200);
  width: max-content;
}

.vector-user-menu__item {
  display: flex;
  align-items: center;
  gap: var(--spacing-50);
}

/* Vector's personal tools are links: blue, and red for a page that doesn't exist. */
.vector-user-menu__label {
  color: var(--color-progressive);
  white-space: nowrap;
}

.vector-user-menu__label--new {
  color: var(--color-link-red);
}
</style>
