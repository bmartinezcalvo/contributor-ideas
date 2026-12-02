import { ref, watch } from 'vue'

/** Places the person cares about: only a name, no dates or exact location. */
export interface SavedPlace {
  title: string
  kind: 'trip' | 'home' | 'visited'
}

const KEY = 'protowiki:places'

function read(): SavedPlace[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}

export const savedPlaces = ref<SavedPlace[]>(read())
watch(
  savedPlaces,
  (v) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(v))
    } catch {
      /* storage unavailable */
    }
  },
  { deep: true },
)

export function savePlace(p: SavedPlace) {
  if (!savedPlaces.value.some((s) => s.title === p.title)) savedPlaces.value.push(p)
}
export function removePlace(title: string) {
  savedPlaces.value = savedPlaces.value.filter((s) => s.title !== title)
}

export const KIND_LABEL: Record<SavedPlace['kind'], string> = {
  trip: 'Going soon',
  home: 'Where I live',
  visited: 'Been there',
}
