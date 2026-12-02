<script setup lang="ts">
/**
 * Handle for {@link useDragReorder}: drag it with a pointer, or focus it and use
 * the arrow keys. A quiet icon-only Codex button with the draggable icon.
 */
import { CdxButton, CdxIcon } from '@wikimedia/codex'
import { cdxIconDraggable } from '@wikimedia/codex-icons'

defineProps<{
  /** Item id, matched by `data-drag-handle` to restore focus after a keyboard move. */
  id: string
  /** Accessible name, e.g. "Move Your impact". */
  label: string
}>()

defineEmits<{
  pointerdown: [event: PointerEvent]
  keydown: [event: KeyboardEvent]
}>()
</script>

<template>
  <CdxButton
    class="drag-handle"
    weight="quiet"
    :aria-label="label"
    :title="`${label} (drag, or use the arrow keys)`"
    :data-drag-handle="id"
    @pointerdown="$emit('pointerdown', $event)"
    @keydown="$emit('keydown', $event)"
  >
    <CdxIcon :icon="cdxIconDraggable" />
  </CdxButton>
</template>

<style scoped>
.drag-handle {
  cursor: grab;
  /* Let the pointer drag instead of scrolling the page on touch. */
  touch-action: none;
}
</style>

<style>
body.is-drag-reordering,
body.is-drag-reordering * {
  cursor: grabbing !important;
  user-select: none;
}
</style>
