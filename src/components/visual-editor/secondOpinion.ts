import { shallowRef } from 'vue'

/**
 * Optional "Ask for a second opinion" hook for the save dialog. A prototype
 * sets a handler while it's mounted; the dialog then offers the action and
 * hands over the changes and summary. Null (default) = production dialog.
 */
export interface SecondOpinionBlock {
  before: string
  after: string
}

export const secondOpinionHandler = shallowRef<
  ((diff: SecondOpinionBlock[], summary: string) => void) | null
>(null)
