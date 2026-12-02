import { nextTick, onBeforeUnmount, ref, type Ref } from 'vue'

/**
 * Drag-to-reorder across one or more lists of ids (pointer and keyboard).
 *
 * Markup contract, all under one `group`:
 * - each list element: `data-drag-group="<group>" data-drag-list="<listKey>"`
 * - each item, a direct child of its list: `data-drag-item="<id>"`
 * - each item's handle: `data-drag-handle="<id>"`, with
 *   `@pointerdown="startDrag(id, $event)"` and `@keydown="onHandleKeydown(id, $event)"`
 *
 * Items reorder live while dragging. Ids in a list that aren't rendered (a
 * module hidden by `v-if`) keep their place relative to the visible ones.
 * Pointer events (not HTML drag and drop) so touch works too.
 */
export function useDragReorder(group: string, lists: Ref<Record<string, string[]>>) {
  const draggingId = ref<string | null>(null)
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

  function onPointerMove(event: PointerEvent): void {
    const id = draggingId.value
    if (!id) return
    lastY = event.clientY
    // The list under the pointer's x, nearest in y (columns side by side, or stacked).
    let best: HTMLElement | null = null
    let bestDistance = Infinity
    for (const el of listElements()) {
      const r = el.getBoundingClientRect()
      if (event.clientX < r.left || event.clientX > r.right) continue
      const d =
        event.clientY < r.top ? r.top - event.clientY : Math.max(0, event.clientY - r.bottom)
      if (d < bestDistance) {
        best = el
        bestDistance = d
      }
    }
    if (!best) return
    const key = best.dataset.dragList!
    const visible = visibleIds(best, id)
    const n = visible.filter((itemId) => {
      const el = best!.querySelector<HTMLElement>(`:scope > [data-drag-item="${CSS.escape(itemId)}"]`)
      if (!el) return false
      const r = el.getBoundingClientRect()
      return r.top + r.height / 2 < event.clientY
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

  function endDrag(): void {
    draggingId.value = null
    cancelAnimationFrame(scrollFrame)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', endDrag)
    window.removeEventListener('pointercancel', endDrag)
    document.body.classList.remove('is-drag-reordering')
  }

  function startDrag(id: string, event: PointerEvent): void {
    if (event.button !== 0) return
    event.preventDefault()
    draggingId.value = id
    lastY = event.clientY
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
    document.body.classList.add('is-drag-reordering')
    scrollFrame = requestAnimationFrame(autoScroll)
  }

  /** Arrow up/down: within the list. Arrow left/right: to the previous/next list. */
  function onHandleKeydown(id: string, event: KeyboardEvent): void {
    const from = locate(id)
    if (!from) return
    const lists = listElements()
    const listIndex = lists.findIndex((el) => el.dataset.dragList === from.key)
    if (listIndex < 0) return
    const visible = visibleIds(lists[listIndex])
    const position = visible.indexOf(id)
    const others = visible.filter((x) => x !== id)

    if (event.key === 'ArrowUp' && position > 0) {
      moveTo(id, from.key, indexAfterVisible(id, from.key, others, position - 1))
    } else if (event.key === 'ArrowDown' && position < visible.length - 1) {
      moveTo(id, from.key, indexAfterVisible(id, from.key, others, position + 1))
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const target = lists[listIndex + (event.key === 'ArrowLeft' ? -1 : 1)]
      if (!target) return
      const key = target.dataset.dragList!
      const targetVisible = visibleIds(target, id)
      moveTo(id, key, indexAfterVisible(id, key, targetVisible, Math.min(position, targetVisible.length)))
    } else {
      return
    }
    event.preventDefault()
    // Moving the element can drop focus; put it back on the handle.
    void nextTick(() =>
      document
        .querySelector<HTMLElement>(`[data-drag-handle="${CSS.escape(id)}"]`)
        ?.focus(),
    )
  }

  onBeforeUnmount(endDrag)

  return { draggingId, startDrag, onHandleKeydown }
}
