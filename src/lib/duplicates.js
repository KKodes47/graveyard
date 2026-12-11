import { normalizeUrl } from './url.js'

const PROTECTED = new Set(['keep', 'opened'])

export function duplicateGroups(items) {
  const map = new Map()
  for (const it of items) {
    const key = normalizeUrl(it.url)
    if (!key) continue
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(it)
  }
  return [...map.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({
      key,
      items: group.slice().sort((a, b) => String(a.addedAt || '').localeCompare(String(b.addedAt || ''))),
    }))
    .sort((a, b) => b.items.length - a.items.length)
}

export function pickKeeper(group, strategy = 'oldest') {
  const preferred = group.items.filter((it) => PROTECTED.has(it.status))
  if (preferred.length) return preferred[0]
  const inbox = group.items.filter((it) => it.status === 'inbox')
  const pool = inbox.length ? inbox : group.items
  if (strategy === 'bar') {
    const bar = pool.find((it) => /bookmarks?\s*bar/i.test(it.folder || ''))
    if (bar) return bar
  }
  if (strategy === 'folder-each') return null
  return pool[0] || group.items[0]
}

function inboxOf(group) {
  return group.items.filter((it) => it.status === 'inbox')
}

export function extrasForGroup(group, strategy = 'oldest', { inboxOnly = true } = {}) {
  const protectedItems = group.items.filter((it) => PROTECTED.has(it.status))
  const inbox = inboxOf(group)
  const conflicts = []

  if (strategy === 'folder-each') {
    const extras = []
    const seen = new Set()
    for (const it of group.items) {
      if (PROTECTED.has(it.status)) {
        seen.add(it.folder || '')
        continue
      }
      if (it.status !== 'inbox' && inboxOnly) continue
      const folder = it.folder || ''
      if (seen.has(folder)) extras.push(it)
      else seen.add(folder)
    }
    const keepersByFolder = new Map()
    for (const it of protectedItems) {
      const folder = it.folder || ''
      const list = keepersByFolder.get(folder) || []
      list.push(it)
      keepersByFolder.set(folder, list)
    }
    for (const [folder, list] of keepersByFolder) {
      if (list.length > 1) {
        conflicts.push({
          key: group.key,
          folder,
          reason: 'multiple-explicit-keepers',
          items: list,
        })
      }
    }
    return { extras: inboxOnly ? extras.filter((it) => it.status === 'inbox') : extras, conflicts }
  }

  if (protectedItems.length > 1) {
    conflicts.push({
      key: group.key,
      reason: 'multiple-explicit-keepers',
      items: protectedItems,
    })
    return { extras: inbox, conflicts }
  }

  const keeper = pickKeeper(group, strategy)
  const extras = (inboxOnly ? inbox : group.items.filter((it) => it.status !== 'deleted')).filter(
    (it) => it.id !== keeper?.id && !PROTECTED.has(it.status),
  )
  return { extras, conflicts }
}

export function extrasForAll(groups, strategy = 'oldest', options = { inboxOnly: true }) {
  const extras = []
  const conflicts = []
  for (const group of groups) {
    const result = extrasForGroup(group, strategy, options)
    extras.push(...result.extras)
    conflicts.push(...result.conflicts)
  }
  return { extras, conflicts }
}

export function planDuplicateAction(items, strategy = 'oldest') {
  return extrasForAll(duplicateGroups(items), strategy, { inboxOnly: true })
}
