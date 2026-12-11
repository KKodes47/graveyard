import { normalizeUrl } from './url.js'

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000

export function buildReport(items, now = Date.now()) {
  const total = items.length
  const dated = items.filter((it) => it.addedAt)
  const times = dated
    .map((it) => new Date(it.addedAt).getTime())
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b)

  const oldest = times[0] ? new Date(times[0]).toISOString() : null
  const newest = times[times.length - 1] ? new Date(times[times.length - 1]).toISOString() : null

  let olderThan3y = 0
  let olderThan1y = 0
  let olderThan5y = 0
  for (const t of times) {
    const age = now - t
    if (age >= YEAR_MS) olderThan1y += 1
    if (age >= 3 * YEAR_MS) olderThan3y += 1
    if (age >= 5 * YEAR_MS) olderThan5y += 1
  }

  const domains = new Map()
  for (const it of items) {
    const d = it.domain || 'unknown'
    domains.set(d, (domains.get(d) || 0) + 1)
  }
  const topDomains = [...domains.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([domain, count]) => ({ domain, count }))

  const seen = new Map()
  let duplicates = 0
  for (const it of items) {
    const key = normalizeUrl(it.url)
    if (!key) continue
    if (seen.has(key)) duplicates += 1
    else seen.set(key, true)
  }

  const emptyTitles = items.filter((it) => !it.title || it.title === it.domain || it.title === it.url).length
  const folders = new Set(items.map((it) => it.folder).filter(Boolean))
  const spanYears =
    oldest && newest ? Math.max(0, (new Date(newest) - new Date(oldest)) / YEAR_MS) : 0

  return {
    total,
    dated: dated.length,
    oldest,
    newest,
    olderThan3y,
    olderThan1y,
    olderThan5y,
    olderThan3yPct: total ? Math.round((olderThan3y / total) * 100) : 0,
    olderThan1yPct: total ? Math.round((olderThan1y / total) * 100) : 0,
    olderThan5yPct: total ? Math.round((olderThan5y / total) * 100) : 0,
    topDomains,
    duplicates,
    emptyTitles,
    folderCount: folders.size,
    spanYears,
  }
}

export function countsByStatus(items) {
  const counts = { inbox: 0, keep: 0, soon: 0, opened: 0, deleted: 0 }
  for (const it of items) {
    if (counts[it.status] != null) counts[it.status] += 1
    else counts.inbox += 1
  }
  const resolved = counts.keep + counts.soon + counts.opened + counts.deleted
  return { ...counts, resolved, remaining: counts.inbox, total: items.length }
}
