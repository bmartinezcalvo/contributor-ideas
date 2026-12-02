/**
 * Articles near a point that could use help, from enwiki GeoData:
 * no lead image → "Needs a photo"; short page → "Needs more information".
 * GeoData caps the radius at 10 km.
 */
const ENWIKI = 'https://en.wikipedia.org/w/api.php'
const SHORT_BYTES = 2500

export type Need = 'photo' | 'info'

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
    .filter((a) => a.needs.length)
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

/** Lead-image thumbnails by title (titles without one are left out). */
export async function thumbnailsOf(
  titles: string[],
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  if (!titles.length) return {}
  const data = await api(
    {
      action: 'query',
      titles: titles.slice(0, 50).join('|'),
      prop: 'pageimages',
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
  const out: Record<string, string> = {}
  for (const pg of data.query?.pages ?? []) {
    if (pg.thumbnail?.source) out[back.get(pg.title) ?? pg.title] = pg.thumbnail.source
  }
  return out
}
