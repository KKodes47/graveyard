import { formatNumber } from './format.js'
const SYSTEM_IDS = new Set(['0', '1', '2', '3'])

// Mirrors the extension's TX_STATES. Kept in one place so adding a state does
// not have to be remembered in three separate inline arrays.
const INFLIGHT_STATES = new Set(['prepared', 'applying', 'partial'])

export function isInflightTransaction(tx) {
  return Boolean(tx && INFLIGHT_STATES.has(tx.state))
}

export function isSystemFolder(folder) {
  if (!folder) return false
  if (SYSTEM_IDS.has(String(folder.chromeId))) return true
  return folder.system === true
}

export function proposedDeletions(items) {
  return items.filter((it) => it.status === 'deleted' && it.chromeId && !it.applied)
}

export function emptyFolderCandidates(folders = []) {
  return folders.filter((folder) => !isSystemFolder(folder) && (folder.urlCount || 0) === 0)
}

export function summarizeApply(items, folders = []) {
  const deletions = proposedDeletions(items)
  const empty = emptyFolderCandidates(folders)
  const chromeItems = items.filter((it) => it.chromeId)
  const leave = chromeItems.filter((it) => it.status !== 'deleted' && it.status !== 'inbox')
  const undecided = chromeItems.filter((it) => it.status === 'inbox')
  return {
    connected: chromeItems.length > 0,
    chromeCount: chromeItems.length,
    deletions,
    empty,
    leave,
    undecided,
  }
}

export function applyPayload(items, folders = [], { removeEmpty = false, transactionId, retryFailed = false } = {}) {
  const summary = summarizeApply(items, folders)
  const payload = {
    type: 'apply',
    deletions: summary.deletions.map((it) => ({
      chromeId: String(it.chromeId),
    })),
    emptyFolders: removeEmpty
      ? summary.empty.map((folder) => ({
          chromeId: String(folder.chromeId),
        }))
      : [],
    retryFailed,
  }
  if (transactionId) payload.transactionId = transactionId
  return payload
}

export function reconcileItems(items, liveItems = [], idMap = {}) {
  const liveById = new Map(liveItems.map((it) => [String(it.chromeId), it]))
  return items.map((it) => {
    if (!it.chromeId) return it
    const mapped = idMap[it.chromeId] || it.chromeId
    const live = liveById.get(String(mapped))
    if (live) {
      return {
        ...it,
        chromeId: String(live.chromeId),
        chromeParentId: live.chromeParentId || it.chromeParentId,
        chromeIndex: live.chromeIndex ?? it.chromeIndex,
        chromeMissing: false,
        applied: false,
        status: it.applied && it.status === 'deleted' ? 'inbox' : it.status,
      }
    }
    if (it.status === 'deleted') {
      return { ...it, chromeMissing: true, applied: true }
    }
    return { ...it, chromeMissing: true }
  })
}

// The popup discriminates on `typeof res.restored === 'number'`; the page used
// to discriminate on truthiness, so a restore that recreated nothing — a repeat
// snapshot restore, or an already-restored transaction — fell through to the
// apply wording and reported "Removed 0 from Chrome" after a restore.
export function isRestoreResult(result) {
  return typeof result?.restored === 'number'
}

export function isMutationOutcome(data) {
  if (!data || data.awaitingConfirm) return false
  return Boolean(data.backup) || typeof data.removed === 'number' || typeof data.restored === 'number'
}

export function resultFromTransaction(tx) {
  if (!tx) return null
  if (tx.restoreState === 'completed' || tx.restoreState === 'partial') {
    return {
      restored: (tx.completed || []).filter((op) => op.restoredId).length,
      failed: tx.failed,
      relocated: tx.relocated,
    }
  }
  if (tx.state === 'completed' || tx.state === 'partial') {
    return {
      removed: (tx.completed || []).length,
      alreadyGone: (tx.satisfied || []).length,
      failed: tx.failed,
    }
  }
  return null
}

export function resultMessage(result) {
  if (!result) return ''
  const n = (value) => formatNumber(value || 0)
  if (isRestoreResult(result)) {
    const parts = [`Restored ${n(result.restored)} bookmarks in Chrome.`]
    if (result.failed?.length) parts.push(`${result.failed.length} failed.`)
    if (result.idempotent || (result.restored === 0 && !result.failed?.length)) {
      parts.push('Nothing was missing, so nothing was recreated.')
    }
    if (result.relocated?.length) {
      parts.push(
        `${n(result.relocated.length)} landed in ${result.relocated[0].landedInLabel} because the original folder was gone.`,
      )
    }
    return parts.join(' ')
  }
  const parts = [`Removed ${n(result.removed)} from Chrome.`]
  if (result.alreadyGone) parts.push(`${n(result.alreadyGone)} had already been deleted in Chrome.`)
  if (result.failed?.length) parts.push(`${result.failed.length} failed.`)
  if (result.idempotent) parts.push('Already applied.')
  return parts.join(' ')
}
