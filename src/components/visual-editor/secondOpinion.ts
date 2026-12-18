import { ref, shallowRef } from 'vue'

/**
 * Optional "Ask for a second opinion" hook for the save dialog. A prototype
 * sets a handler while it's mounted; the dialog then offers the action and
 * hands over the changes and summary. Null (default) = production dialog.
 */
export interface SecondOpinionBlock {
  /** Empty for a new paragraph. */
  before: string
  after: string
  /**
   * A new paragraph goes at the end of this section (by its heading); else after the lead.
   * With `newSection`, the new section goes after this one.
   */
  section?: string
  /** A whole new section with this heading; `after` holds its paragraphs, split by blank lines. */
  newSection?: string
}

export const secondOpinionHandler = shallowRef<
  ((diff: SecondOpinionBlock[], summary: string) => void) | null
>(null)

/**
 * When true (and a handler is set), "Publish changes" opens the second opinion
 * first instead of the save dialog. Off by default.
 */
export const secondOpinionFirst = ref(false)

/**
 * Set by the editor while it's mounted: opens its save dialog with the current
 * changes. The second opinion dialog's Back uses it.
 */
export const openSaveDialog = shallowRef<(() => void) | null>(null)

/**
 * Review comments in the article, like comments in a shared document. A
 * prototype sets a session before the editor mounts; the editor applies the
 * author's changes, highlights each comment's text in pink and shows the
 * comments as cards beside it (desktop). Null (default) = no comments.
 */
export interface EditorCommentReply {
  id: string
  author: string
  text: string
}

export interface EditorComment {
  id: string
  author: string
  text: string
  /** The commented text, found again in the article by its words. */
  quote: string
  replies: EditorCommentReply[]
}

export interface ReviewSession {
  /** reviewer: someone asked you (read only, add comments). author: you asked (edit, reply). */
  role: 'reviewer' | 'author'
  /** Your name, on comments and replies you write. */
  you: string
  /** The author's changes, applied to the article when the editor opens. */
  blocks: SecondOpinionBlock[]
  /** Who made the changes, for the marker beside them ("Emily Carter", "You"). */
  changesBy: string
  /** Edited in place by the editor: the prototype watches and saves them. */
  comments: EditorComment[]
  /** Replaces "Publish changes…" (the reviewer's "Send review…"). */
  publishLabel?: string
  /** Replaces the publish flow (the reviewer sends the review instead). */
  onPublish?: () => void
  /** Called once the author published. */
  onPublished?: () => void
}

export const reviewSession = ref<ReviewSession | null>(null)

/** Set by the editor: how many changes the author made, and which one is in view. */
export const reviewChanges = ref({ count: 0, current: -1 })
/** Set by the editor: scrolls to a change (0-based). */
export const goToReviewChange = shallowRef<((index: number) => void) | null>(null)
