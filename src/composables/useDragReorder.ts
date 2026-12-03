import { nextTick, onBeforeUnmount, ref, type Ref } from 'vue'

/**
 * Drag-to-reorder across one or more lists of ids. The whole item is the drag
 * surface (Codex `--cursor-grab`, `--cursor-grabbing` while moving).
 *
 * Markup contract, all under one `group`:
 * - each list element: `data-drag-group="<group>" data-drag-list="<listKey>"`
 * - each item, a direct child of its list: `data-drag-item="<id>"`, `tabindex="0"`,
 *   `@pointerdown="startDrag(id, $event)"`, `@keydown="onItemKeydown(id, $event)"`
 *   (class `drag-reorder-item` gives it the grab cursor, from global.css)
 *
 * - Mouse/pen: the drag starts once the pointer moves a few pixels, so a click
 *   on a link or button inside the item still works (and a drag never clicks).
 * - Touch: press and hold, then move — a quick swipe still scrolls the page.
 * - Keyboard: focus the item; arrow up/down move it within its list, arrow
 *   left/right to the previous/next list.
 *
 * Items reorder live while dragging. Ids in a list that aren't rendered (a
 * module hidden by `v-if`) keep their place relative to the visible ones.
 */
const MOUSE_THRESHOLD = 5
const TOUCH_SLOP = 8
const TOUCH_HOLD_MS = 350

export function useDragReorder(group: string, lists: Ref<Record<string, string[]>>) {
  const draggingId = ref<string | null>(null)
  let pending: { id: string; x: number; y: number; touch: boolean } | null = null
  let holdTimer = 0
  let lastY = 0
  let scrollFrame = 0

  function locate(id: string): { key: string; index: number } | null {
    for (const [key, ids] of Object.entries(lists.value)) {
      const index = ids.indexOf(id)
      if (index >= 0) return { key, index }
    }
    return null
  }

  /** Move `id` to `index` of `key`, counted with `id` already taken out. */
  function moveTo(id: string, key: string, index: number): void {
    const from = locate(id)
    if (!from || !(key in lists.value)) return
    if (from.key === key && from.index === index) return
    const next: Record<string, string[]> = {}
    for (const [k, ids] of Object.entries(lists.value)) next[k] = [...ids]
    next[from.key].splice(from.index, 1)
    next[key].splice(Math.max(0, Math.min(index, next[key].length)), 0, id)
    lists.value = next
  }

  function listElements(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll<HTMLElement>(`[data-drag-group="${group}"][data-drag-list]`),
    )
  }

  function visibleIds(listEl: HTMLElement, except?: string): string[] {
    return Array.from(listEl.children)
      .map((el) => (el as HTMLElement).dataset?.dragItem)
      .filter((id): id is string => !!id && id !== except)
  }

  /** Index in `key` (with `id` taken out) for "after the first `n` visible items". */
  function indexAfterVisible(id: string, key: string, visible: string[], n: number): number {
    const ids = lists.value[key].filter((x) => x !== id)
    if (n <= 0) return visible.length ? ids.indexOf(visible[0]) : ids.length
    return ids.indexOf(visible[Math.min(n, visible.length) - 1]) + 1
  }

  function reorderAt(id: string, x: number, y: number): void {
    // The list under the pointer's x, nearest in y (columns side by side, or stacked).
    let best: HTMLElement | null = null
    let bestDistance = Infinity
    for (const el of listElements()) {
      const r = el.getBoundingClientRect()
      if (x < r.left || x > r.right) continue
      const d = y < r.top ? r.top - y : Math.max(0, y - r.bottom)
      if (d < bestDistance) {
        best = el
        bestDistance = d
      }
    }
    if (!best) return
    const key = best.dataset.dragList!
    const visible = visibleIds(best, id)
    const n = visible.filter((itemId) => {
      const el = best!.querySelector<HTMLElement>(
        `:scope > [data-drag-item="${CSS.escape(itemId)}"]`,
      )
      if (!el) return false
      const r = el.getBoundingClientRect()
      return r.top + r.height / 2 < y
    }).length
    moveTo(id, key, indexAfterVisible(id, key, visible, n))
  }

  function autoScroll(): void {
    if (!draggingId.value) return
    const edge = 80
    if (lastY < edge) window.scrollBy(0, -12)
    else if (lastY > window.innerHeight - edge) window.scrollBy(0, 12)
    scrollFrame = requestAnimationFrame(autoScroll)
  }

  /** While a touch drag is on, the finger moves the item, not the page. */
  function blockTouchScroll(event: TouchEvent): void {
    if (draggingId.value) event.preventDefault()
  }

  function preventNativeDrag(event: DragEvent): void {
    event.preventDefault()
  }

  /** A drag that ends over a link or button must not also click it. */
  function swallowClick(event: MouseEvent): void {
    event.preventDefault()
    event.stopPropagation()
  }

  function begin(): void {
    if (!pending) return
    draggingId.value = pending.id
    document.body.classList.add('is-drag-reordering')
    window.getSelection()?.removeAllRanges()
    if (pending.touch) {
      window.addEventListener('touchmove', blockTouchScroll, { passive: false })
    }
    scrollFrame = requestAnimationFrame(autoScroll)
  }

  function onPointerMove(event: PointerEvent): void {
    lastY = event.clientY
    if (draggingId.value) {
      reorderAt(draggingId.value, event.clientX, event.clientY)
      return
    }
    if (!pending) return
    const distance = Math.hypot(event.clientX - pending.x, event.clientY - pending.y)
    if (pending.touch) {
      // Moved before the hold: it's a scroll, not a drag.
      if (distance > TOUCH_SLOP) end()
    } else if (distance > MOUSE_THRESHOLD) {
      begin()
    }
  }

  function end(): void {
    const dragged = draggingId.value !== null
    pending = null
    draggingId.value = null
    clearTimeout(holdTimer)
    cancelAnimationFrame(scrollFrame)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
    window.removeEventListener('touchmove', blockTouchScroll)
    window.removeEventListener('dragstart', preventNativeDrag)
    document.body.classList.remove('is-drag-reordering')
    if (dragged) {
      window.addEventListener('click', swallowClick, { capture: true, once: true })
      // If no click follows the pointerup, don't swallow a later one.
      setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0)
    }
  }

  function startDrag(id: string, event: PointerEvent): void {
    if (event.button !== 0 || pending || draggingId.value) return
    const target = event.target as Element | null
    if (target?.closest('input, textarea, select, [contenteditable="true"], .cdx-menu')) return
    const touch = event.pointerType === 'touch'
    pending = { id, x: event.clientX, y: event.clientY, touch }
    lastY = event.clientY
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    // Links and images inside the item would start the browser's own drag.
    window.addEventListener('dragstart', preventNativeDrag)
    if (touch) holdTimer = window.setTimeout(begin, TOUCH_HOLD_MS)
  }

  /** Arrow up/down: within the list. Arrow left/right: to the previous/next list. */
  function onItemKeydown(id: string, event: KeyboardEvent): void {
    // Only when the item itself has focus, not a link or button inside it.
    if (event.target !== event.currentTarget) return
    const from = locate(id)
    if (!from) return
    const allLists = listElements()
    const listIndex = allLists.findIndex((el) => el.dataset.dragList === from.key)
    if (listIndex < 0) return
    const visible = visibleIds(allLists[listIndex])
    const position = visible.indexOf(id)
    const others = visible.filter((x) => x !== id)

    if (event.key === 'ArrowUp' && position > 0) {
      moveTo(id, from.key, indexAfterVisible(id, from.key, others, position - 1))
    } else if (event.key === 'ArrowDown' && position < visible.length - 1) {
      moveTo(id, from.key, indexAfterVisible(id, from.key, others, position + 1))
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const target = allLists[listIndex + (event.key === 'ArrowLeft' ? -1 : 1)]
      if (!target) return
      const key = target.dataset.dragList!
      const targetVisible = visibleIds(target, id)
      moveTo(
        id,
        key,
        indexAfterVisible(id, key, targetVisible, Math.min(position, targetVisible.length)),
      )
    } else {
      return
    }
    event.preventDefault()
    // Moving the element can drop focus; put it back on the item.
    void nextTick(() =>
      document
        .querySelector<HTMLElement>(
          `[data-drag-group="${group}"] > [data-drag-item="${CSS.escape(id)}"]`,
        )
        ?.focus(),
    )
  }

  onBeforeUnmount(end)

  return { draggingId, startDrag, onItemKeydown }
}
