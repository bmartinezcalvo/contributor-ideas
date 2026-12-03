import { ref, watch } from 'vue'

import type { Need } from './placesApi'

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
/** Put the places in the order of `titles` (from dragging). */
export function reorderPlaces(titles: string[]) {
  const byTitle = new Map(savedPlaces.value.map((p) => [p.title, p]))
  savedPlaces.value = titles.map((t) => byTitle.get(t)).filter((p): p is SavedPlace => !!p)
}

export const KIND_LABEL: Record<SavedPlace['kind'], string> = {
  trip: 'Going soon',
  home: 'Where I live',
  visited: 'Been there',
}

/**
 * The person's plans: articles they mean to visit, in the order they'll visit
 * them. One plan for "Near me now" (`near`) and one per place they're planning
 * a visit to (`trip:<place>`). Kept in this browser only.
 */
export interface PlanItem {
  title: string
  description?: string
  thumbnail?: string
  /** Metres from where you were when you added it ("Near me now"). */
  distance?: number
  needs: Need[]
}

const PLANS_KEY = 'protowiki:places-plans'

function readPlans(): Record<string, PlanItem[]> {
  try {
    return JSON.parse(localStorage.getItem(PLANS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

export const plans = ref<Record<string, PlanItem[]>>(readPlans())
watch(
  plans,
  (v) => {
    try {
      localStorage.setItem(PLANS_KEY, JSON.stringify(v))
    } catch {
      /* storage unavailable */
    }
  },
  { deep: true },
)

export function togglePlanItem(key: string, item: PlanItem) {
  const plan = plans.value[key] ?? []
  plans.value = {
    ...plans.value,
    [key]: plan.some((p) => p.title === item.title)
      ? plan.filter((p) => p.title !== item.title)
      : [...plan, item],
  }
}

/** Put a plan in the order of `titles` (from dragging). */
export function reorderPlan(key: string, titles: string[]) {
  const byTitle = new Map((plans.value[key] ?? []).map((p) => [p.title, p]))
  plans.value = {
    ...plans.value,
    [key]: titles.map((t) => byTitle.get(t)).filter((p): p is PlanItem => !!p),
  }
}
