import { SYSTEM_IDS, countTreeNodes, isValidBackupTree, shouldReplaceBaseline } from './tree.js'

export const TX_STATES = {
  PREPARED: 'prepared',
  APPLYING: 'applying',
  PARTIAL: 'partial',
  COMPLETED: 'completed',
  RESTORED: 'restored',
}

export function remainingOps(tx) {
  const done = new Set([
    ...(tx?.completed || []).map((op) => op.chromeId),
    ...(tx?.satisfied || []).map((op) => op.chromeId),
  ])
  return (tx?.planned || []).filter((op) => !done.has(op.chromeId))
}

export function unknownIncomingIds(tx, payload = {}) {
  const known = new Set(
    [...(tx?.planned || []), ...(tx?.completed || []), ...(tx?.satisfied || [])].map((op) => String(op.chromeId)),
  )
  return [...(payload.deletions || []), ...(payload.emptyFolders || [])]
    .map((row) => String(row.chromeId || ''))
    .filter((id) => id && !known.has(id))
}

export function recordSatisfied(tx, op, now = new Date().toISOString()) {
  if ((tx.satisfied || []).some((row) => row.chromeId === op.chromeId)) return tx
  return {
    ...tx,
    satisfied: [...(tx.satisfied || []), { ...op, at: now }],
    failed: (tx.failed || []).filter((row) => row.chromeId !== op.chromeId),
    updatedAt: now,
  }
}

export function remainingFailed(tx) {
  const done = new Set((tx?.completed || []).map((op) => op.chromeId))
  return (tx?.failed || []).filter((row) => !done.has(row.chromeId))
}

export function mergeTx(base, journal) {
  if (!base) return null
  if (!journal) return base
  if (journal.id && base.id && journal.id !== base.id) return base
  return { ...base, ...journal, tree: base.tree }
}

export const TX_HISTORY_LIMIT = 5

export function capTxById(byId, currentId) {
  const map = { ...(byId || {}) }
  const ids = Object.keys(map)
  if (ids.length <= TX_HISTORY_LIMIT) return map
  const ranked = ids.sort((a, b) => String(map[a]?.updatedAt || '').localeCompare(String(map[b]?.updatedAt || '')))
  const keep = new Set(ranked.slice(-TX_HISTORY_LIMIT))
  if (currentId) keep.add(currentId)
  for (const id of ids) {
    if (!keep.has(id)) delete map[id]
  }
  return map
}

export function publicTransaction(tx) {
  if (!tx) return null
  const rest = { ...tx }
  delete rest.tree
  return rest
}

export function createApplyTransaction({ id, tree, planned, now = new Date().toISOString() }) {
  if (!isValidBackupTree(tree)) {
    throw new Error('Backup tree is empty or invalid. Aborting without changing Chrome.')
  }
  if (!id) throw new Error('Transaction ID required.')
  if (!Array.isArray(planned) || planned.length === 0) {
    throw new Error('No planned operations.')
  }
  return {
    id,
    type: 'apply',
    state: TX_STATES.PREPARED,
    createdAt: now,
    updatedAt: now,
    restoredAt: null,
    restoreState: null,
    tree,
    treeCount: countTreeNodes(tree),
    planned: planned.map((op) => ({ ...op })),
    completed: [],
    failed: [],
    satisfied: [],
    idMap: {},
  }
}

export function canApply(tx, payload) {
  if (!tx) return { ok: true, resume: false }
  const remaining = remainingOps(tx)
  const failed = remainingFailed(tx)
  if (failed.length > 0) return { ok: true, resume: true, reason: 'retry-failed' }
  if (tx.state === TX_STATES.COMPLETED && remaining.length === 0) {
    if (payload && unknownIncomingIds(tx, payload).length) {
      return { ok: true, resume: false, reason: 'new-batch' }
    }
    return { ok: false, idempotent: true, reason: 'already-completed' }
  }
  if (tx.state === TX_STATES.RESTORED) {
    return { ok: true, resume: false, reason: 'new-after-restore' }
  }
  if (
    tx.state === TX_STATES.PREPARED ||
    tx.state === TX_STATES.APPLYING ||
    tx.state === TX_STATES.PARTIAL
  ) {
    return { ok: true, resume: true }
  }
  return { ok: true, resume: false }
}

export function canRestore(tx) {
  if (!tx) return { ok: false, reason: 'no-transaction' }
  if (!tx.completed?.length) return { ok: false, reason: 'nothing-completed' }
  if (tx.restoreState === TX_STATES.COMPLETED) {
    return { ok: false, idempotent: true, reason: 'already-restored' }
  }
  return { ok: true }
}

export function recordSuccess(tx, op, now = new Date().toISOString()) {
  if ((tx.completed || []).some((row) => row.chromeId === op.chromeId)) return tx
  return {
    ...tx,
    state: TX_STATES.APPLYING,
    updatedAt: now,
    completed: [
      ...(tx.completed || []),
      { ...op, at: now, journalSeq: (tx.completed || []).length },
    ],
    failed: (tx.failed || []).filter((row) => row.chromeId !== op.chromeId),
  }
}

export function recordFailure(tx, op, error, now = new Date().toISOString()) {
  const failed = (tx.failed || []).filter((row) => row.chromeId !== op.chromeId)
  return {
    ...tx,
    state: TX_STATES.APPLYING,
    updatedAt: now,
    failed: [...failed, { ...op, error: String(error), at: now }],
  }
}

export function finalizeApply(tx, now = new Date().toISOString()) {
  const remaining = remainingOps(tx)
  const failed = remainingFailed(tx)
  const state = remaining.length === 0 && failed.length === 0 ? TX_STATES.COMPLETED : TX_STATES.PARTIAL
  return { ...tx, state, updatedAt: now }
}

// Relocations are journaled, not just reported: a service worker that dies
// mid-restore must not lose the record of which bookmarks landed somewhere
// other than where they came from. Merged by chromeId so a resumed restore
// re-recording the same landing stays idempotent.
export function mergeRelocated(existing, incoming) {
  const byId = new Map((existing || []).map((row) => [row.chromeId, row]))
  for (const row of incoming || []) byId.set(row.chromeId, row)
  return [...byId.values()]
}

export function markRestoreProgress(tx, { idMap, restoredOps, failed, relocated, done, now = new Date().toISOString() }) {
  const completed = (tx.completed || []).map((op) => {
    const match = restoredOps.find((row) => row.chromeId === op.chromeId)
    return match ? { ...op, restoredId: match.restoredId } : op
  })
  return {
    ...tx,
    completed,
    idMap: { ...tx.idMap, ...idMap },
    restoreFailed: failed || [],
    restoreRelocated: mergeRelocated(tx.restoreRelocated, relocated),
    restoreState: done ? TX_STATES.COMPLETED : TX_STATES.PARTIAL,
    restoredAt: done ? now : tx.restoredAt,
    state: done ? TX_STATES.RESTORED : tx.state,
    updatedAt: now,
  }
}

export function applyResult(tx) {
  return {
    transactionId: tx.id,
    state: tx.state,
    removed: (tx.completed || []).length,
    alreadyGone: (tx.satisfied || []).length,
    failed: tx.failed || [],
    remaining: remainingOps(tx).length,
    planned: (tx.planned || []).length,
  }
}

export function isSystemFolderId(id) {
  return SYSTEM_IDS.has(String(id))
}

export { shouldReplaceBaseline, isValidBackupTree }
