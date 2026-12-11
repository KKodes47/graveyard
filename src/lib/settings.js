export const SITTING_OPTIONS = [5, 10, 25]
export const DEFAULT_SITTING = 10
export const SITTING_KEY = 'graveyard-sitting-length'

export function loadSittingLength() {
  try {
    const n = Number(localStorage.getItem(SITTING_KEY))
    return SITTING_OPTIONS.includes(n) ? n : DEFAULT_SITTING
  } catch {
    return DEFAULT_SITTING
  }
}

export function saveSittingLength(value) {
  const n = SITTING_OPTIONS.includes(value) ? value : DEFAULT_SITTING
  try {
    localStorage.setItem(SITTING_KEY, String(n))
  } catch {
    /* ignore quota */
  }
  return n
}
