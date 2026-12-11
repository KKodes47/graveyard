const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000

export function matchesQuery(item, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  return [item.title, item.url, item.domain, item.folder, item.health].some((value) =>
    String(value || '').toLowerCase().includes(q),
  )
}

export function filterItems(items, { q = '', health = '', neverOpened = false, domain = '', olderYears = 0, status = '' } = {}, now = Date.now()) {
  const older = Number(olderYears) || 0
  return (items || []).filter((item) => {
    if (status && item.status !== status) return false
    if (domain && item.domain !== domain) return false
    if (health && item.health !== health) return false
    if (neverOpened && !item.neverOpened) return false
    if (!matchesQuery(item, q)) return false
    if (older) {
      if (!item.addedAt) return false
      if (now - new Date(item.addedAt).getTime() < older * YEAR_MS) return false
    }
    return true
  })
}
