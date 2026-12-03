/**
 * Articles near a point, from enwiki GeoData, with what the page itself shows
 * they need: no lead image → "Needs a photo"; short page → "Needs more
 * information". Every article is returned; `suggestionNeeds` adds citations
 * and fixes. GeoData caps the radius at 10 km.
 */
const ENWIKI = 'https://en.wikipedia.org/w/api.php'
const SHORT_BYTES = 2500

/**
 * What an article needs: `photo` and `info` from the page itself (lead image,
 * length); `citations` and `fixes` from the Visual Editor's own suggestion
 * checks run on the article (see `suggestionNeeds`).
 */
export type Need = 'photo' | 'info' | 'citations' | 'fixes'

export const NEED_LABEL: Record<Need, string> = {
  photo: 'Needs a photo',
  info: 'Needs more information',
  citations: 'Needs citations',
  fixes: 'Needs fixes',
}

/**
 * The editor task an article opens on (`?task=` of the Visual Editor template):
 * the preferred need when it has it (the list's tab), else its first need.
 */
const NEED_TASK: Record<Need, string> = {
  photo: 'photo',
  info: 'info',
  citations: 'references',
  fixes: 'fixes',
}
const NEED_ORDER: Need[] = ['photo', 'info', 'citations', 'fixes']
export function editorTask(needs: readonly Need[], preferred?: Need): string | undefined {
  const need = preferred && needs.includes(preferred) ? preferred : NEED_ORDER.find((n) => needs.includes(n))
  return need ? NEED_TASK[need] : undefined
}

export interface NearbyArticle {
  title: string
  description?: string
  thumbnail?: string
  distance: number
  length: number
  needs: Need[]
}

export interface Point {
  lat: number
  lon: number
}

function api(params: Record<string, string>, signal?: AbortSignal) {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })
  return fetch(`${ENWIKI}?${q}`, { signal }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json()
  })
}

export async function coordinatesOf(title: string, signal?: AbortSignal): Promise<Point | null> {
  const data = await api(
    { action: 'query', prop: 'coordinates', titles: title, redirects: '1' },
    signal,
  )
  const c = data.query?.pages?.[0]?.coordinates?.[0]
  return c ? { lat: c.lat, lon: c.lon } : null
}

export async function articlesNear(
  p: Point,
  radiusKm: number,
  signal?: AbortSignal,
): Promise<NearbyArticle[]> {
  const geo = await api(
    {
      action: 'query',
      list: 'geosearch',
      gscoord: `${p.lat}|${p.lon}`,
      gsradius: String(Math.min(10, radiusKm) * 1000),
      gslimit: '100',
      gsnamespace: '0',
    },
    signal,
  )
  const hits: { title: string; dist: number }[] = geo.query?.geosearch ?? []
  // Page images are capped at 50 per request, so ask in chunks of 50.
  const details = new Map<string, any>()
  for (let i = 0; i < hits.length; i += 50) {
    const chunk = hits.slice(i, i + 50)
    const data = await api(
      {
        action: 'query',
        titles: chunk.map((h) => h.title).join('|'),
        prop: 'pageimages|info|description',
        piprop: 'thumbnail',
        pithumbsize: '160',
        pilimit: '50',
      },
      signal,
    )
    for (const pg of data.query?.pages ?? []) details.set(pg.title, pg)
  }
  return hits
    .map((h): NearbyArticle => {
      const pg = details.get(h.title) ?? {}
      const needs: Need[] = []
      if (!pg.thumbnail) needs.push('photo')
      if ((pg.length ?? 0) < SHORT_BYTES) needs.push('info')
      return {
        title: h.title,
        description: pg.description,
        thumbnail: pg.thumbnail?.source,
        distance: h.dist,
        length: pg.length ?? 0,
        needs,
      }
    })
}

export async function searchPlaces(
  q: string,
  signal?: AbortSignal,
): Promise<{ title: string; description?: string }[]> {
  if (!q.trim()) return []
  const data = await api(
    {
      action: 'query',
      generator: 'prefixsearch',
      gpssearch: q,
      gpslimit: '8',
      prop: 'description|coordinates',
    },
    signal,
  )
  const pages: any[] = data.query?.pages ?? []
  return pages
    .filter((p) => p.coordinates)
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => ({ title: p.title, description: p.description }))
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`
}

export const DEMO_POINT: Point & { label: string } = {
  lat: 40.4169,
  lon: -3.7035,
  label: 'Puerta del Sol, Madrid',
}

export interface PageDetails {
  description?: string
  thumbnail?: string
  needs: Need[]
}

/**
 * Description, lead image and what each page needs (as for nearby articles:
 * no lead image → photo, short page → information), by the titles asked for.
 */
export async function pageDetails(
  titles: string[],
  signal?: AbortSignal,
): Promise<Record<string, PageDetails>> {
  if (!titles.length) return {}
  const data = await api(
    {
      action: 'query',
      titles: titles.slice(0, 50).join('|'),
      prop: 'pageimages|info|description',
      piprop: 'thumbnail',
      pithumbsize: '160',
      redirects: '1',
    },
    signal,
  )
  // Map redirect/normalized titles back to the ones asked for.
  const back = new Map<string, string>()
  for (const r of [...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])]) {
    back.set(r.to, back.get(r.from) ?? r.from)
  }
  const out: Record<string, PageDetails> = {}
  for (const pg of data.query?.pages ?? []) {
    const needs: Need[] = []
    if (!pg.thumbnail) needs.push('photo')
    if ((pg.length ?? 0) < SHORT_BYTES) needs.push('info')
    out[back.get(pg.title) ?? pg.title] = {
      description: pg.description,
      thumbnail: pg.thumbnail?.source,
      needs,
    }
  }
  return out
}

/* ---- Suggestions in an article (citations, fixes) ---- */

/** The editor's suggestion types behind "Needs citations". */
const CITATION_TYPES = new Set(['addReference', 'citationNeeded', 'convertReference'])
/** The editor's suggestion types behind "Needs fixes" (the quick, non-experimental ones). */
export const FIX_TYPES = [
  'doubleBold',
  'duplicateLink',
  'headingLevel',
  'imageCaption',
  'yearLink',
  'textMatch-cliches',
  'textMatch-editorializing',
  'textMatch-relative-time-ref',
] as const
const FIX_TYPE_SET = new Set<string>(FIX_TYPES)

const suggestionCache = new Map<string, Promise<Need[]>>()

/**
 * Runs the Visual Editor's quick suggestion checks on an article's Parsoid
 * HTML, the same the editor runs when it opens, so the tabs match what the
 * editor will show. Kept in memory only (not the article cache in storage).
 */
export function suggestionNeeds(title: string, signal?: AbortSignal): Promise<Need[]> {
  let found = suggestionCache.get(title)
  if (!found) {
    found = (async () => {
      const [{ detectSuggestions }, { wikimediaApiFetchHeaders }] = await Promise.all([
        import('@/components/visual-editor/engine/checks'),
        import('@/config'),
      ])
      const res = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(title)}`,
        { signal, headers: { Accept: 'text/html; charset=utf-8', ...wikimediaApiFetchHeaders('page-html') } },
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
      // As the editor sees it: the body's content inside a parser-output root.
      const root = doc.createElement('div')
      root.className = 'mw-parser-output'
      root.append(...Array.from(doc.body.childNodes))
      doc.body.append(root)
      const findings = await detectSuggestions(
        root,
        { host: 'en.wikipedia.org', lang: 'en', title },
        { experiencedEditor: false, atLeast25Edits: false, syncOnly: true },
      )
      const needs: Need[] = []
      if (findings.some((f) => CITATION_TYPES.has(f.type))) needs.push('citations')
      if (findings.some((f) => FIX_TYPE_SET.has(f.type))) needs.push('fixes')
      return needs
    })()
    // A failed or aborted check can be tried again later.
    found.catch(() => suggestionCache.delete(title))
    suggestionCache.set(title, found)
  }
  return found
}
