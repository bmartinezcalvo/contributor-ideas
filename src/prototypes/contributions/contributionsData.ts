/**
 * Contributions data: a newcomer fixture that shows every status, plus a real
 * loader (enwiki `list=usercontribs`) for any username.
 */

export type EditStatus = 'live' | 'edited-since' | 'reverted' | 'second-opinion'

export interface Contribution {
  id: number
  title: string
  section?: string
  summary: string
  timestamp: string
  sizeDiff: number
  status: EditStatus
  /** How many people edited the article after this edit (edited-since). */
  editedSinceBy?: number
  /** Reverted: who and why. */
  revertedBy?: string
  revertReason?: string
  thanks?: string[]
  /** Page views since the edit (fixture only). */
  viewsSince?: number
  /** Second opinion: who was asked. */
  askedTo?: string
  diff?: { before: string; after: string }
}

const day = (n: number, h = 12, m = 0) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

export const FIXTURE_USER = 'Lucía Reads'

export const FIXTURE_CONTRIBUTIONS: Contribution[] = [
  {
    id: 11,
    title: 'Retiro Park',
    section: 'Crystal Palace',
    summary: 'Added opening hours and the 2024 restoration',
    timestamp: day(0, 10, 12),
    sizeDiff: 312,
    status: 'second-opinion',
    askedTo: 'your mentor, Samwalton9',
    diff: {
      before: 'The Crystal Palace was built in 1887.',
      after:
        'The Crystal Palace was built in 1887 and reopened in 2024 after a two-year restoration.',
    },
  },
  {
    id: 10,
    title: 'Lavapiés',
    section: 'Culture',
    summary: 'Added the Tabacalera cultural centre',
    timestamp: day(1, 18, 40),
    sizeDiff: 541,
    status: 'live',
    viewsSince: 412,
    thanks: ['Ser Amantio'],
  },
  {
    id: 9,
    title: 'Lavapiés',
    section: 'History',
    summary: 'Fixed a date',
    timestamp: day(1, 18, 22),
    sizeDiff: -3,
    status: 'edited-since',
    editedSinceBy: 1,
    viewsSince: 412,
  },
  {
    id: 8,
    title: 'Mercado de San Miguel',
    summary: 'This is the best market in Madrid, a must see!',
    timestamp: day(3, 13, 5),
    sizeDiff: 88,
    status: 'reverted',
    revertedBy: 'Bbb23',
    revertReason: 'Promotional language without a source',
    viewsSince: 0,
    diff: {
      before: 'The market reopened in 2009 as a gourmet food market.',
      after:
        'The market reopened in 2009 as a gourmet food market. This is the best market in Madrid, a must see!',
    },
  },
  {
    id: 7,
    title: 'Madrid Río',
    section: 'Design',
    summary: 'Added the architects with a source',
    timestamp: day(3, 12, 30),
    sizeDiff: 405,
    status: 'live',
    viewsSince: 1890,
  },
  {
    id: 6,
    title: 'Gran Vía',
    section: 'Buildings',
    summary: 'Added Telefónica Building height',
    timestamp: day(8, 20, 15),
    sizeDiff: 126,
    status: 'edited-since',
    editedSinceBy: 3,
    viewsSince: 9840,
    thanks: ['Asqueladd', 'Drmies'],
  },
  {
    id: 5,
    title: 'Templo de Debod',
    section: 'History',
    summary: '',
    timestamp: day(9, 9, 48),
    sizeDiff: 230,
    status: 'reverted',
    revertedBy: 'ClueBot NG',
    revertReason: 'Text added without a source',
    viewsSince: 0,
    diff: {
      before: 'The temple was moved to Madrid in 1968.',
      after: 'The temple was moved to Madrid in 1968. Locals say it is haunted at night.',
    },
  },
  {
    id: 4,
    title: 'Templo de Debod',
    summary: 'Typo',
    timestamp: day(9, 9, 40),
    sizeDiff: -1,
    status: 'live',
    viewsSince: 2210,
  },
  {
    id: 3,
    title: 'Chamberí',
    section: 'Transport',
    summary: 'Added the Chamberí ghost station',
    timestamp: day(16, 17, 2),
    sizeDiff: 597,
    status: 'live',
    viewsSince: 760,
  },
]

const ENWIKI = 'https://en.wikipedia.org/w/api.php'

/**
 * Real contributions. Status comes from what the API tells us: the
 * `mw-reverted` tag, or whether the edit is still the latest one (`top`).
 * A manual revert without the tag reads as "edited since".
 */
export async function fetchContributions(
  username: string,
  signal?: AbortSignal,
): Promise<Contribution[]> {
  const params = new URLSearchParams({
    action: 'query',
    list: 'usercontribs',
    ucuser: username,
    uclimit: '50',
    ucprop: 'ids|title|timestamp|comment|sizediff|flags|tags',
    format: 'json',
    formatversion: '2',
    origin: '*',
  })
  const res = await fetch(`${ENWIKI}?${params}`, { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  if (data.error) throw new Error(data.error.info)
  const items = data.query?.usercontribs ?? []
  return items.map((c: any): Contribution => {
    const tags: string[] = c.tags ?? []
    const sectionMatch = /\/\*\s*(.+?)\s*\*\//.exec(c.comment ?? '')
    const summary = (c.comment ?? '').replace(/\/\*.*?\*\//, '').trim()
    let status: EditStatus = 'edited-since'
    if (tags.includes('mw-reverted')) status = 'reverted'
    else if (c.top) status = 'live'
    return {
      id: c.revid,
      title: c.title,
      section: sectionMatch?.[1],
      summary,
      timestamp: c.timestamp,
      sizeDiff: c.sizediff ?? 0,
      status,
    }
  })
}

export function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const diff = Math.round(
    (new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000,
  )
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

export function compact(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n)
}
