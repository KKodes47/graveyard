import Dexie from 'dexie'

export const db = new Dexie('graveyard')

db.version(1).stores({
  items: 'id, status, domain, addedAt',
  meta: 'key',
})
db.version(2).stores({
  items: 'id, status, domain, addedAt, order',
  meta: 'key',
})
db.version(3).stores({
  items: 'id, status, domain, addedAt, order, chromeId',
  meta: 'key',
})

const UNDO_LIMIT = 80
const BACKUP_LIMIT = 5

// The change log was the only unbounded store: every reconnect re-offers the
// current transaction's completed ops, so it grew for the life of the profile
// and rode along in every downloaded progress file. Trim whole transactions,
// never part of one — a half-trimmed transaction would be re-appended by the
// next reconnect and grow straight back.
export const CHANGE_LOG_TX_LIMIT = 20
export const CHANGE_LOG_ENTRY_LIMIT = 4000

const META_KEYS = [
  'startedAt',
  'sourceName',
  'sourceFormat',
  'undo',
  'chromeTree',
  'chromeFolders',
  'backups',
  'changeLog',
  'chromeTransaction',
  'hygiene',
  'pendingApplyId',
]

export async function loadMeta(key) {
  const row = await db.meta.get(key)
  return row ? row.value : null
}

export async function persistMeta(key, value) {
  await db.meta.put({ key, value })
}

export async function loadAll() {
  const [items, ...metaRows] = await Promise.all([db.items.toArray(), ...META_KEYS.map((key) => db.meta.get(key))])
  const meta = {}
  META_KEYS.forEach((key, i) => {
    meta[key] = metaRows[i]?.value
  })
  return {
    items,
    startedAt: meta.startedAt || null,
    sourceName: meta.sourceName || '',
    sourceFormat: meta.sourceFormat || '',
    chromeTree: meta.chromeTree || null,
    chromeFolders: meta.chromeFolders || [],
    backups: meta.backups || [],
    changeLog: meta.changeLog || [],
    chromeTransaction: meta.chromeTransaction || null,
    hygiene: meta.hygiene || { previousHealth: {}, lastVisitAt: null, lastScanAt: null },
    pendingApplyId: meta.pendingApplyId || null,
  }
}

export async function replaceAll(items, meta = {}) {
  await db.transaction('rw', db.items, db.meta, async () => {
    await db.items.clear()
    await db.meta.clear()
    if (items.length) await db.items.bulkPut(items)
    await db.meta.bulkPut([
      { key: 'startedAt', value: meta.startedAt || new Date().toISOString() },
      { key: 'sourceName', value: meta.sourceName || '' },
      { key: 'sourceFormat', value: meta.sourceFormat || '' },
      { key: 'undo', value: [] },
      { key: 'chromeTree', value: meta.chromeTree || null },
      { key: 'chromeFolders', value: meta.chromeFolders || [] },
      { key: 'backups', value: meta.backups || [] },
      { key: 'changeLog', value: meta.changeLog || [] },
      { key: 'chromeTransaction', value: meta.chromeTransaction || null },
      { key: 'hygiene', value: meta.hygiene || { previousHealth: {}, lastVisitAt: null, lastScanAt: null } },
      { key: 'pendingApplyId', value: meta.pendingApplyId || null },
    ])
  })
}

export async function persistItem(item) {
  await db.items.put(item)
}

export async function persistItems(items) {
  if (items.length) await db.items.bulkPut(items)
}

export async function pushUndo(entry) {
  const row = (await db.meta.get('undo')) || { key: 'undo', value: [] }
  const next = [...(row.value || []), entry].slice(-UNDO_LIMIT)
  await db.meta.put({ key: 'undo', value: next })
}

export async function popUndo() {
  const row = (await db.meta.get('undo')) || { key: 'undo', value: [] }
  const stack = row.value || []
  if (!stack.length) return null
  const entry = stack[stack.length - 1]
  await db.meta.put({ key: 'undo', value: stack.slice(0, -1) })
  return entry
}

export async function pushBackup(backup) {
  if (!backup?.treeCount && !(Array.isArray(backup?.tree) && backup.tree.length)) {
    const row = (await db.meta.get('backups')) || { key: 'backups', value: [] }
    return row.value || []
  }
  const row = (await db.meta.get('backups')) || { key: 'backups', value: [] }
  const existing = row.value || []
  const next = [...existing.filter((item) => item.id !== backup.id), backup].slice(-BACKUP_LIMIT)
  await db.meta.put({ key: 'backups', value: next })
  return next
}

export function changeLogKey(entry) {
  return `${entry?.transactionId || ''}:${entry?.chromeId || ''}:${entry?.op || ''}`
}

export function transactionLogEntries(tx, { restore = false } = {}) {
  if (!tx?.id) return []
  if (restore || tx.restoreState === 'completed' || tx.restoreState === 'partial') {
    return (tx.completed || [])
      .filter((op) => op.restoredId)
      .map((op) => ({
        ...op,
        op: 'restore',
        at: tx.restoredAt || op.at || tx.updatedAt,
        transactionId: tx.id,
      }))
  }
  return (tx.completed || [])
    .filter((op) => !op.alreadyGone)
    .map((op) => ({ ...op, at: op.at || tx.updatedAt, transactionId: tx.id }))
}

export function trimChangeLog(entries, { txLimit = CHANGE_LOG_TX_LIMIT, entryLimit = CHANGE_LOG_ENTRY_LIMIT } = {}) {
  const list = entries || []
  const order = []
  const groups = new Map()
  for (const entry of list) {
    const key = entry?.transactionId || ''
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key).push(entry)
  }
  // Newest transaction first, so the one still in flight is always the keeper.
  const keep = []
  let total = 0
  for (const key of [...order].reverse()) {
    const group = groups.get(key)
    if (keep.length >= txLimit) break
    if (keep.length && total + group.length > entryLimit) break
    keep.push(group)
    total += group.length
  }
  return keep.reverse().flat()
}

export function mergeChangeLog(existing, entries) {
  const next = [...(existing || [])]
  const seen = new Set(next.map(changeLogKey))
  for (const entry of entries || []) {
    const key = changeLogKey(entry)
    if (!key || seen.has(key)) continue
    seen.add(key)
    next.push(entry)
  }
  return next
}

export async function pushChangeLog(entries) {
  const row = (await db.meta.get('changeLog')) || { key: 'changeLog', value: [] }
  const next = trimChangeLog(mergeChangeLog(row.value || [], entries))
  await db.meta.put({ key: 'changeLog', value: next })
  return next
}

export async function clearAll() {
  await db.transaction('rw', db.items, db.meta, async () => {
    await db.items.clear()
    await db.meta.clear()
  })
}
