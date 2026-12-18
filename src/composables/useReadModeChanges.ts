import { ref, watch } from 'vue'

/**
 * Mock settings → Others → "Read mode changes": opt-in variations of the
 * reading view, kept in this browser.
 */
export interface ReadModeChanges {
  /** Desktop: page actions (Edit, View history, Watch…) as icon-only quiet buttons, label on hover. */
  iconOnlyTabs: boolean
}

const STORAGE_KEY = 'protowiki:read-mode-changes:v1'
const DEFAULTS: ReadModeChanges = { iconOnlyTabs: false }

function load(): ReadModeChanges {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS }
  } catch {
    return { ...DEFAULTS }
  }
}

export const readModeChanges = ref<ReadModeChanges>(load())

watch(
  readModeChanges,
  (value) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    } catch {
      /* storage unavailable: the setting lasts for this visit */
    }
  },
  { deep: true },
)
