import { ALLOWED_ORIGINS, appQueryUrls, isAppUrl } from './lib/origins.js'
import { nonceSeen, validateMessage } from './lib/schema.js'
import { collectFolders, flatten, isValidBackupTree, pushBackupRecord, shouldReplaceBaseline, verifyStoredBackup } from './lib/tree.js'
import {
  applyResult,
  canApply,
  canRestore,
  capTxById,
  createApplyTransaction,
  finalizeApply,
  isSystemFolderId,
  markRestoreProgress,
  mergeTx,
  publicTransaction,
  recordFailure,
  recordSatisfied,
  recordSuccess,
  remainingFailed,
  remainingOps,
  unknownIncomingIds,
} from './lib/transaction.js'
import { BODY_LIMIT, cacheFresh, mapPool, readPrefix, SCAN_CONCURRENCY } from './lib/scan.js'
import { alreadyRestoredOp, nodeExists, parentLabel, resolveParentId, snapshotCreatePlan, sortRestoreOps } from './lib/restore.js'
import { classifyHealth } from './lib/health.js'

const MUTATION_TTL_MS = 30 * 60 * 1000

// Cancellation is read once per probe, so keep it in memory and let storage
// be the durable copy for a worker that restarts mid-scan.
let healthCancelled = false

const APP_URLS = ALLOWED_ORIGINS.map((origin) => `${origin}/`)

async function snapshot() {
  const tree = await chrome.bookmarks.getTree()
  return {
    tree,
    items: flatten(tree),
    folders: collectFolders(tree),
  }
}



async function loadState() {
  const data = await chrome.storage.local.get([
    'graveyardTx',
    'graveyardTxJournal',
    'baselineBackup',
    'lastBackup',
    'backups',
    'usedNonces',
    'graveyardTxById',
  ])
  const tx = mergeTx(data.graveyardTx, data.graveyardTxJournal)
  const byId = capTxById(data.graveyardTxById || {}, tx?.id)
  if (tx?.id) byId[tx.id] = tx
  // lastBackup is the pre-0.4.2 name for the same record.
  const baselineBackup = data.baselineBackup || data.lastBackup || null
  const backups = data.backups || (baselineBackup ? [baselineBackup] : [])
  return {
    tx,
    baselineBackup,
    backups,
    usedNonces: data.usedNonces || {},
    byId,
  }
}

async function persistVerified(tx, { baselineBackup, backups, prepare = false } = {}) {
  const journal = {
    id: tx.id,
    state: tx.state,
    updatedAt: tx.updatedAt,
    completed: tx.completed || [],
    failed: tx.failed || [],
    satisfied: tx.satisfied || [],
    restoreState: tx.restoreState || null,
    restoredAt: tx.restoredAt || null,
    idMap: tx.idMap || {},
    restoreFailed: tx.restoreFailed || [],
    restoreRelocated: tx.restoreRelocated || [],
  }
  const payload = { graveyardTxJournal: journal }
  if (prepare) {
    payload.graveyardTx = tx
    payload.graveyardTxById = capTxById({ ...(await loadState()).byId, [tx.id]: tx }, tx.id)
    if (baselineBackup) payload.baselineBackup = baselineBackup
    if (backups) payload.backups = backups
  }
  await chrome.storage.local.set(payload)
  if (prepare) {
    const round = (await chrome.storage.local.get('graveyardTx')).graveyardTx
    if (!round || !verifyStoredBackup(round, tx)) {
      throw new Error('Backup persist verification failed. Chrome was not changed.')
    }
  }
  const stored = (await chrome.storage.local.get('graveyardTxJournal')).graveyardTxJournal
  if (!stored || stored.id !== tx.id || stored.completed.length !== journal.completed.length) {
    throw new Error('Journal persist verification failed.')
  }
  return mergeTx(tx, stored)
}

async function captureLiveOp(entry, op) {
  if (isSystemFolderId(entry.chromeId)) throw new Error('Refusing to mutate a system folder.')
  const [node] = await chrome.bookmarks.get(String(entry.chromeId))
  return {
    op,
    chromeId: node.id,
    parentId: node.parentId,
    index: node.index ?? 0,
    title: node.title || '',
    url: node.url || null,
    dateAdded: node.dateAdded || null,
    depth: op === 'removeTree' ? 1 : 2,
  }
}

// A node that is already absent is not a failure: the goal state — not in
// Chrome — is the state we are in. Recording it as failed instead used to
// pin the transaction in 'partial' forever, because a vanished node can
// never be captured on a retry either. Satisfied ops carry no url, so
// restore skips them: we must not recreate something we did not delete.
async function classifyPlanError(row, op, err) {
  const exists = await nodeExists(chrome.bookmarks, row.chromeId)
  if (exists) return { failed: { chromeId: row.chromeId, op, error: err.message || String(err) } }
  return { satisfied: { chromeId: String(row.chromeId), op, alreadyGone: true, satisfiedAtPlan: true } }
}

async function planOperations(payload) {
  const planned = []
  const missing = []
  const satisfied = []
  function sort(result) {
    if (result.failed) missing.push(result.failed)
    else satisfied.push(result.satisfied)
  }
  for (const row of payload.deletions || []) {
    try {
      planned.push(await captureLiveOp(row, 'remove'))
    } catch (err) {
      sort(await classifyPlanError(row, 'remove', err))
    }
  }
  for (const row of payload.emptyFolders || []) {
    if (isSystemFolderId(row.chromeId)) continue
    try {
      const children = await chrome.bookmarks.getChildren(String(row.chromeId))
      if (children.length) continue
      planned.push(await captureLiveOp(row, 'removeTree'))
    } catch (err) {
      sort(await classifyPlanError(row, 'removeTree', err))
    }
  }
  return { planned, missing, satisfied }
}

async function applyChanges(payload) {
  const state = await loadState()
  let tx = payload.transactionId
    ? state.tx?.id === payload.transactionId
      ? state.tx
      : state.byId[payload.transactionId] || null
    : state.tx

  if (tx) {
    const gate = canApply(tx, payload)
    if (gate.idempotent) {
      const live = await snapshot()
      return { ok: true, idempotent: true, liveItems: live.items, liveFolders: live.folders, backup: tx, ...applyResult(tx) }
    }
    if (gate.reason === 'new-after-restore' || gate.reason === 'new-batch') {
      if (payload.transactionId && payload.transactionId === tx.id) {
        payload = { ...payload, transactionId: crypto.randomUUID() }
      }
      tx = null
    }
  }

  if (tx && payload.retryFailed) {
    const retry = remainingFailed(tx)
    // A partial transaction shows "Retry failed" in the app, but the app always
    // sends the full current delete list. Anything decided since the first
    // attempt has to be folded into this transaction: dropping it applied the
    // old failures, reported success, and left the new deletes silently
    // unapplied. They are covered by this transaction's verified tree, so a
    // restore still puts them back.
    const extra = new Set(unknownIncomingIds(tx, payload))
    if (retry.length || extra.size) {
      const retryPayload = {
        deletions: [
          ...retry.filter((op) => op.op !== 'removeTree').map((op) => ({ chromeId: op.chromeId })),
          ...(payload.deletions || []).filter((row) => extra.has(String(row.chromeId))),
        ],
        emptyFolders: [
          ...retry.filter((op) => op.op === 'removeTree').map((op) => ({ chromeId: op.chromeId })),
          ...(payload.emptyFolders || []).filter((row) => extra.has(String(row.chromeId))),
        ],
      }
      const { planned, missing, satisfied } = await planOperations(retryPayload)
      const plannedIds = new Set((tx.planned || []).map((op) => op.chromeId))
      tx = {
        ...tx,
        planned: [...(tx.planned || []), ...planned.filter((op) => !plannedIds.has(op.chromeId))],
        failed: missing,
      }
      for (const op of satisfied) tx = recordSatisfied(tx, op)
      await persistVerified(tx)
    }
  }

  if (!tx) {
    const snap = await snapshot()
    if (!isValidBackupTree(snap.tree)) {
      throw new Error('Could not capture a live Chrome bookmark tree. Chrome was not changed.')
    }
    const { planned, missing, satisfied } = await planOperations(payload)
    if (!planned.length && !missing.length && !satisfied.length) {
      throw new Error('No planned operations.')
    }
    if (!planned.length && !missing.length) {
      const live = await snapshot()
      return {
        ok: true,
        alreadyGone: satisfied.length,
        removed: 0,
        failed: [],
        liveItems: live.items,
        liveFolders: live.folders,
      }
    }
    if (!planned.length) {
      throw new Error(`No live bookmarks matched. ${missing[0].error}`)
    }
    tx = createApplyTransaction({
      id: payload.transactionId || crypto.randomUUID(),
      tree: snap.tree,
      planned,
    })
    if (missing.length) tx = { ...tx, failed: missing }
    for (const op of satisfied) tx = recordSatisfied(tx, op)
    const backupRecord = {
      id: tx.id,
      tree: tx.tree,
      treeCount: tx.treeCount,
      at: tx.createdAt,
    }
    const replace = shouldReplaceBaseline(state.baselineBackup, tx.tree)
    const backups = pushBackupRecord(state.backups, backupRecord)
    await persistVerified(tx, {
      baselineBackup: replace ? backupRecord : undefined,
      backups,
      prepare: true,
    })
  }

  tx = { ...tx, state: 'applying', updatedAt: new Date().toISOString() }
  await persistVerified(tx)

  for (const op of remainingOps(tx)) {
    try {
      if (op.op === 'removeTree') {
        const children = await chrome.bookmarks.getChildren(String(op.chromeId))
        if (children.length) throw new Error('Folder is not empty.')
        await chrome.bookmarks.removeTree(String(op.chromeId))
      } else {
        await chrome.bookmarks.remove(String(op.chromeId))
      }
      tx = recordSuccess(tx, op)
      await persistVerified(tx)
    } catch (err) {
      const exists = await nodeExists(chrome.bookmarks, op.chromeId)
      if (!exists) {
        tx = recordSatisfied(tx, { ...op, alreadyGone: true })
        await persistVerified(tx)
      } else {
        tx = recordFailure(tx, op, err.message || String(err))
        await persistVerified(tx)
      }
    }
  }

  tx = finalizeApply(tx)
  await persistVerified(tx)
  const live = await snapshot()
  return {
    ok: true,
    liveItems: live.items,
    liveFolders: live.folders,
    backup: tx,
    idMap: tx.idMap,
    ...applyResult(tx),
  }
}

function recordRelocation(relocated, op, parent) {
  if (!parent.relocated) return
  relocated.push({
    chromeId: op.chromeId,
    title: op.title || '',
    url: op.url || null,
    requestedParentId: parent.requested,
    landedIn: parent.parentId,
    landedInLabel: parentLabel(parent.parentId),
  })
}

async function restoreFromOps(tx, chromeBookmarks) {
  const ops = sortRestoreOps(tx.completed)
  const idMap = { ...(tx.idMap || {}) }
  const restoredOps = []
  const failed = []
  const relocated = []
  for (const op of ops) {
    if (alreadyRestoredOp(op) && (await nodeExists(chromeBookmarks, op.restoredId))) continue
    try {
      const parent = await resolveParentId(chromeBookmarks, op.parentId, idMap)
      const created = await chromeBookmarks.create({
        parentId: parent.parentId,
        title: op.title,
        url: op.url || undefined,
        index: op.index,
      })
      idMap[op.chromeId] = created.id
      restoredOps.push({ chromeId: op.chromeId, restoredId: created.id })
      recordRelocation(relocated, op, parent)
      const next = markRestoreProgress(tx, { idMap, restoredOps: [...restoredOps], failed, relocated, done: false })
      await persistVerified(next)
      tx = next
    } catch (err) {
      failed.push({ chromeId: op.chromeId, error: err.message || String(err) })
      const next = markRestoreProgress(tx, { idMap, restoredOps, failed, relocated, done: false })
      await persistVerified(next)
      tx = next
    }
  }
  const pending = ops.filter((op) => !idMap[op.chromeId] && !restoredOps.some((row) => row.chromeId === op.chromeId))
  const done = pending.length === 0 && failed.length === 0
  tx = markRestoreProgress(tx, { idMap, restoredOps, failed, relocated, done })
  await persistVerified(tx)
  return { tx, created: restoredOps.length }
}

async function restoreFromSnapshot(tx, chromeBookmarks) {
  const plan = snapshotCreatePlan(tx.tree)
  const idMap = { ...(tx.idMap || {}) }
  const restoredOps = []
  const failed = []
  const relocated = []
  for (const op of plan) {
    if (await nodeExists(chromeBookmarks, idMap[op.chromeId] || op.chromeId)) {
      idMap[op.chromeId] = idMap[op.chromeId] || op.chromeId
      continue
    }
    try {
      const parent = await resolveParentId(chromeBookmarks, op.parentId, idMap)
      const created = await chromeBookmarks.create({
        parentId: parent.parentId,
        title: op.title,
        url: op.url || undefined,
        index: op.index,
      })
      idMap[op.chromeId] = created.id
      restoredOps.push({ chromeId: op.chromeId, restoredId: created.id })
      recordRelocation(relocated, op, parent)
    } catch (err) {
      failed.push({ chromeId: op.chromeId, error: err.message || String(err) })
    }
  }
  const done = failed.length === 0
  tx = markRestoreProgress(tx, { idMap, restoredOps, failed, relocated, done })
  await persistVerified(tx)
  return { tx, created: restoredOps.length }
}

async function restoreBackup(payload) {
  const state = await loadState()
  const tx =
    (payload.transactionId && (state.tx?.id === payload.transactionId ? state.tx : state.byId[payload.transactionId])) ||
    state.tx
  const gate = canRestore(tx)
  if (!gate.ok) {
    if (gate.idempotent) {
      const live = await snapshot()
      return { ok: true, idempotent: true, restored: 0, liveItems: live.items, liveFolders: live.folders, backup: tx, idMap: tx.idMap }
    }
    throw new Error(gate.reason === 'nothing-completed' ? 'Nothing was successfully deleted, so there is nothing to restore.' : 'No backup to restore.')
  }
  const run =
    payload.mode === 'snapshot' ? await restoreFromSnapshot(tx, chrome.bookmarks) : await restoreFromOps(tx, chrome.bookmarks)
  const restoredTx = run.tx
  const live = await snapshot()
  const restored = run.created
  return {
    ok: true,
    restored,
    state: restoredTx.restoreState,
    failed: restoredTx.restoreFailed || [],
    idMap: restoredTx.idMap,
    liveItems: live.items,
    liveFolders: live.folders,
    backup: restoredTx,
    relocated: restoredTx.restoreRelocated || [],
  }
}

function isExtensionPage(sender) {
  const extOrigin = `chrome-extension://${chrome.runtime.id}`
  const url = sender?.url || ''
  const origin = sender?.origin || ''
  if (sender?.id && sender.id !== chrome.runtime.id) return false
  if (url.startsWith(`${extOrigin}/`)) return true
  return origin === extOrigin && !sender?.tab
}

async function setPendingBadge(on) {
  await chrome.action.setBadgeText({ text: on ? '!' : '' })
  if (on) await chrome.action.setBadgeBackgroundColor({ color: '#c45c26' })
}

async function deliverMutationResult(pending, result) {
  const payload = {
    source: 'graveyard-extension',
    type: 'result',
    requestId: pending.requestId,
    ...result,
  }
  await chrome.storage.local.remove('pendingMutation')
  await setPendingBadge(false)
  if (!pending.tabId) return
  try {
    await chrome.tabs.sendMessage(pending.tabId, { ...payload, type: 'mutation-result' })
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: pending.tabId },
        world: 'MAIN',
        func: (data) => {
          window.postMessage(data, window.location.origin)
        },
        args: [payload],
      })
    } catch {
      /* tab closed */
    }
  }
}

async function queueMutation(payload, sender) {
  const { pendingMutation: previous } = await chrome.storage.local.get('pendingMutation')
  if (previous?.requestId && previous.requestId !== payload.requestId) {
    await deliverMutationResult(previous, { ok: false, error: 'Superseded by a newer request.' })
  }
  let count = (payload.deletions || []).length + (payload.emptyFolders || []).length
  if (payload.type === 'restore') {
    const state = await loadState()
    const tx = payload.transactionId
      ? state.tx?.id === payload.transactionId
        ? state.tx
        : state.byId[payload.transactionId]
      : state.tx
    count = payload.mode === 'snapshot' ? tx?.treeCount || 0 : tx?.completed?.length || 0
  }
  const pending = {
    requestId: payload.requestId,
    tabId: sender?.tab?.id || null,
    queuedAt: Date.now(),
    payload,
    summary: {
      type: payload.type,
      mode: payload.mode || null,
      count,
    },
  }
  await chrome.storage.local.set({ pendingMutation: pending })
  await setPendingBadge(true)
  return {
    ok: true,
    awaitingConfirm: true,
    action: payload.type,
    type: payload.type,
    count,
    transactionId: payload.transactionId || null,
  }
}

async function confirmQueuedMutation() {
  const { pendingMutation } = await chrome.storage.local.get('pendingMutation')
  if (!pendingMutation) throw new Error('Nothing waiting to confirm.')
  if (Date.now() - pendingMutation.queuedAt > MUTATION_TTL_MS) {
    await deliverMutationResult(pendingMutation, { ok: false, error: 'That request expired. Ask again from Graveyard.' })
    throw new Error('That request expired. Ask again from Graveyard.')
  }
  const payload = pendingMutation.payload
  let result
  try {
    if (payload.type === 'apply') result = await applyChanges(payload)
    else if (payload.type === 'restore') result = await restoreBackup(payload)
    else throw new Error('Unknown queued operation.')
  } catch (err) {
    result = { ok: false, error: err.message || String(err) }
  }
  await deliverMutationResult(pendingMutation, result)
  if (result.ok === false) throw new Error(result.error)
  return result
}

async function cancelQueuedMutation() {
  const { pendingMutation } = await chrome.storage.local.get('pendingMutation')
  if (!pendingMutation) return { ok: true }
  await deliverMutationResult(pendingMutation, { ok: false, error: 'Cancelled in the extension popup.' })
  return { ok: true }
}

async function handleAppMessage(message, sender) {
  const parsed = validateMessage(message)
  if (!parsed.ok) throw new Error(parsed.error)
  const state = await loadState()
  const replay = nonceSeen(state.usedNonces, parsed.value.nonce)
  if (!replay.ok) throw new Error(replay.error)
  await chrome.storage.local.set({ usedNonces: replay.store })
  if (parsed.value.type === 'ping') {
    const permissions = await currentPermissions()
    const { pendingMutation } = await chrome.storage.local.get('pendingMutation')
    let liveItems
    let liveFolders
    if (state.tx && ['applying', 'partial', 'completed', 'restored'].includes(state.tx.state)) {
      const live = await snapshot()
      liveItems = live.items
      liveFolders = live.folders
    }
    return {
      ok: true,
      type: 'pong',
      permissions,
      transaction: publicTransaction(state.tx),
      pendingMutation: pendingMutation
        ? {
            type: pendingMutation.summary?.type || pendingMutation.payload?.type,
            transactionId: pendingMutation.payload?.transactionId || null,
            queuedAt: pendingMutation.queuedAt,
          }
        : null,
      liveItems,
      liveFolders,
    }
  }
  if (parsed.value.type === 'visits') return lookupVisits(parsed.value)
  if (parsed.value.type === 'healthCancel') {
    healthCancelled = true
    await chrome.storage.local.set({ healthCancelled: true })
    return { ok: true, cancelled: true }
  }
  if (parsed.value.type === 'health') return scanHealth(parsed.value)
  if (parsed.value.type === 'apply' || parsed.value.type === 'restore') {
    return queueMutation(parsed.value, sender)
  }
  throw new Error('Unknown extension action.')
}

async function currentPermissions() {
  const history = await chrome.permissions.contains({ permissions: ['history'] })
  const fetchHosts = await chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] })
  return { history, fetch: fetchHosts }
}

async function lookupVisits(payload) {
  const perms = await currentPermissions()
  if (!perms.history) return { ok: false, error: 'permission-needed', want: 'history' }
  const visits = []
  for (const url of payload.urls) {
    try {
      const rows = await chrome.history.getVisits({ url })
      const last = rows.reduce((max, row) => Math.max(max, row.visitTime || 0), 0)
      visits.push({
        url,
        visitCount: rows.length,
        lastVisitAt: last ? new Date(last).toISOString() : null,
        neverOpened: rows.length === 0,
      })
    } catch {
      visits.push({ url, visitCount: 0, lastVisitAt: null, neverOpened: true })
    }
  }
  return { ok: true, visits }
}

async function probeUrl(url) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    let res
    try {
      res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal })
      if (res.status === 405 || res.status === 501 || res.status === 400) {
        res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal })
      }
    } catch {
      res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal })
    }
    let bodyStart = ''
    const type = res.headers.get('content-type') || ''
    if (res.status === 200 && /text|html/i.test(type)) {
      bodyStart = await readPrefix(res, BODY_LIMIT)
    }
    return classifyHealth({
      status: res.status,
      ok: res.ok,
      redirected: res.redirected,
      url,
      finalUrl: res.url,
      bodyStart,
    })
  } catch (err) {
    return classifyHealth({ url, error: err?.name === 'AbortError' ? 'timeout' : 'network' })
  } finally {
    clearTimeout(timer)
  }
}

async function scanHealth(payload) {
  const perms = await currentPermissions()
  if (!perms.fetch) return { ok: false, error: 'permission-needed', want: 'fetch' }
  healthCancelled = false
  await chrome.storage.local.set({ healthCancelled: false })
  const { healthCache } = await chrome.storage.local.get('healthCache')
  const cache = healthCache || {}
  const now = Date.now()
  const results = await mapPool(payload.urls, SCAN_CONCURRENCY, async (url) => {
    const cached = cache[url]
    if (!payload.force && cacheFresh(cached, now)) return { url, ...cached, cached: true }
    const classified = await probeUrl(url)
    const row = { url, ...classified, checkedAt: new Date().toISOString() }
    cache[url] = row
    return row
  }, async () => {
    if (healthCancelled) return true
    const stored = await chrome.storage.local.get('healthCancelled')
    healthCancelled = Boolean(stored.healthCancelled)
    return healthCancelled
  })
  const keys = Object.keys(cache)
  if (keys.length > 4000) {
    const oldest = keys
      .sort((a, b) => String(cache[a]?.checkedAt || '').localeCompare(String(cache[b]?.checkedAt || '')))
      .slice(0, keys.length - 4000)
    for (const key of oldest) delete cache[key]
  }
  await chrome.storage.local.set({ healthCache: cache })
  return { ok: true, results: results.filter(Boolean), cancelled: healthCancelled }
}

function waitForComplete(tabId, existingStatus) {
  if (existingStatus === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated)
      resolve()
    }, 8000)
    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(timer)
        chrome.tabs.onUpdated.removeListener(onUpdated)
        resolve()
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated)
  })
}

async function findAppTab() {
  const tabs = await chrome.tabs.query({ url: appQueryUrls() })
  return tabs.find((tab) => isAppUrl(tab.url))
}

async function openApp() {
  const existing = await findAppTab()
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true })
    if (existing.windowId) await chrome.windows.update(existing.windowId, { focused: true })
    await waitForComplete(existing.id, existing.status)
    return existing
  }
  const home = APP_URLS[0] // Graveyard runs on this computer: always open the local app
  const created = await chrome.tabs.create({ url: home })
  await waitForComplete(created.id, created.status)
  return created
}

async function deliver(tabId, payload) {
  const message = {
    source: 'graveyard-extension',
    type: payload.type,
    items: payload.items || [],
    folders: payload.folders || [],
    tree: payload.tree || null,
  }
  await chrome.storage.local.set({ pending: { ...payload, at: Date.now() } })
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: (data) => {
        try {
          sessionStorage.setItem('graveyard-pending', JSON.stringify(data))
        } catch {
          /* ignore quota */
        }
        window.postMessage(data, window.location.origin)
        return true
      },
      args: [message],
    })
    return result?.result === true
  } catch {
    return true
  }
}

async function importBookmarks() {
  const snap = await snapshot()
  if (!snap.items.length) throw new Error('No bookmarks found in Chrome.')
  const tab = await openApp()
  const ok = await deliver(tab.id, { type: 'import', ...snap })
  if (!ok) throw new Error('Opened Graveyard, but could not hand over the list. Reload the Graveyard tab and try again.')
  return snap.items.length
}

function skipUrl(url) {
  return !url || /^(javascript:|data:|chrome:|chrome-extension:|about:|edge:|file:|devtools:)/i.test(url)
}

async function saveActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (!tab?.url || skipUrl(tab.url)) throw new Error('This tab cannot be saved.')
  const app = await openApp()
  const ok = await deliver(app.id, {
    type: 'add',
    items: [{ url: tab.url, title: tab.title || '' }],
  })
  if (!ok) throw new Error('Could not save this tab. Reload the Graveyard tab and try again.')
  return 1
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action === 'confirmMutation' || message?.action === 'cancelMutation') {
    if (!isExtensionPage(sender)) {
      sendResponse({ ok: false, error: 'Confirm must come from the extension popup.' })
      return false
    }
    const run = message.action === 'confirmMutation' ? confirmQueuedMutation() : cancelQueuedMutation()
    run
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }))
    return true
  }

  if (message?.source === 'graveyard-app') {
    const from = sender.origin || sender.tab?.url || sender.url || ''
    if (!isAppUrl(from)) {
      sendResponse({ ok: false, error: 'Rejected origin.' })
      return false
    }
    handleAppMessage(message, sender)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }))
    return true
  }

  const run =
    message?.action === 'import'
      ? importBookmarks()
      : message?.action === 'save'
        ? saveActiveTab()
        : null
  if (!run) return undefined
  run
    .then((count) => sendResponse({ ok: true, count }))
    .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }))
  return true
})
