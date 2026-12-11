import { formatDuration } from './format.js'

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000
const MONTH_MS = 30 * 24 * 60 * 60 * 1000

export function scanEta({ checked = 0, total = 0, startedAt, now = Date.now() } = {}) {
  if (!total) return { label: '', remainingMs: null }
  if (!checked) return { label: 'Starting…', remainingMs: null }
  const left = Math.max(0, total - checked)
  if (left === 0) return { label: 'Finishing…', remainingMs: 0 }
  const elapsed = Math.max(1, now - startedAt)
  const remainingMs = (left * elapsed) / checked
  return { remainingMs, label: `about ${formatDuration(remainingMs)} left` }
}

export function buildDigest(items, { now = Date.now(), previousHealth = {} } = {}) {
  const list = items || []
  const gone = list.filter((it) => it.health === 'gone')
  const moved = list.filter((it) => it.health === 'moved')
  const blocked = list.filter((it) => it.health === 'blocked')
  const uncertain = list.filter((it) => it.health === 'uncertain')
  const diedThisMonth = list.filter((it) => {
    if (it.health !== 'gone' && it.health !== 'moved') return false
    const prev = previousHealth[it.id]
    if (prev === 'alive') return true
    if (!it.healthAt) return false
    return now - new Date(it.healthAt).getTime() <= MONTH_MS
  })
  const neverOpened = list.filter((it) => it.neverOpened)
  const neverOpened3y = neverOpened.filter((it) => {
    const stamp = it.lastVisitAt || it.addedAt
    if (!stamp) return true
    return now - new Date(stamp).getTime() >= 3 * YEAR_MS
  })
  const scanned = list.filter((it) => it.health).length
  const visited = list.filter((it) => it.lastVisitAt || it.neverOpened === true || it.neverOpened === false).length

  return {
    scanned,
    visited,
    gone: gone.length,
    moved: moved.length,
    blocked: blocked.length,
    uncertain: uncertain.length,
    diedThisMonth: diedThisMonth.length,
    diedThisMonthItems: diedThisMonth,
    neverOpened: neverOpened.length,
    neverOpened3y: neverOpened3y.length,
    neverOpened3yItems: neverOpened3y,
    goneItems: gone,
    movedItems: moved,
  }
}

export function snapshotHealth(items) {
  const out = {}
  for (const it of items || []) {
    if (it.health) out[it.id] = it.health
  }
  return out
}
