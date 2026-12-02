/**
 * A shared draft travels inside the link itself (`?d=`), so a link sent by
 * WhatsApp opens on another phone without a backend. Prototype only: in
 * production the draft would be stored server-side.
 */
export interface SharedDraft {
  article: string
  author: string
  summary: string
  message: string
  canSuggest: boolean
  blocks: { before: string; after: string }[]
}

export const EXAMPLE_DRAFT: SharedDraft = {
  article: 'Retiro Park',
  author: 'Lucía Reads',
  summary: 'Added the 2024 restoration of the Crystal Palace',
  message: 'Is this written clearly? It is my first edit.',
  canSuggest: true,
  blocks: [
    {
      before:
        'The Crystal Palace was built in 1887 to host an exhibition of plants from the Philippines.',
      after:
        'The Crystal Palace was built in 1887 to host an exhibition of plants from the Philippines. It reopened in 2024 after a two-year restoration.',
    },
  ],
}

const MAX_BLOCKS = 3
const MAX_CHARS = 700

export function encodeDraft(d: SharedDraft): string {
  const trimmed: SharedDraft = {
    ...d,
    blocks: d.blocks.slice(0, MAX_BLOCKS).map((b) => ({
      before: b.before.slice(0, MAX_CHARS),
      after: b.after.slice(0, MAX_CHARS),
    })),
  }
  const bytes = new TextEncoder().encode(JSON.stringify(trimmed))
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeDraft(s: string): SharedDraft | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}

/** Word-level diff (same approach as the save dialog's visual review). */
export function wordDiff(before: string, after: string) {
  const a = before.split(/(\s+)/)
  const b = after.split(/(\s+)/)
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: { text: string; type: 'same' | 'ins' | 'del' }[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ text: a[i], type: 'same' })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ text: a[i++], type: 'del' })
    else out.push({ text: b[j++], type: 'ins' })
  }
  while (i < m) out.push({ text: a[i++], type: 'del' })
  while (j < n) out.push({ text: b[j++], type: 'ins' })
  return out
}
