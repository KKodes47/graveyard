import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { itemsFromRaw, parseBookmarkFile } from '../lib/parse.js'
import { normalizeUrl } from '../lib/url.js'
import { parseSessionJson } from '../lib/export.js'
import { buildReport, countsByStatus } from '../lib/report.js'
import { isInflightTransaction, isMutationOutcome, reconcileItems } from '../lib/chrome.js'
import { loadSittingLength, saveSittingLength, SITTING_OPTIONS } from '../lib/settings.js'
import { EXT_SOURCE, isTrustedPageMessage, pingExtension, askVisits, askHealth, cancelHealthScan } from '../lib/extension.js'
import { snapshotHealth } from '../lib/digest.js'
import {
  clearAll,
  loadAll,
  persistItem,
  persistItems,
  persistMeta,
  popUndo,
  pushBackup,
  pushChangeLog,
  pushUndo,
  replaceAll,
  transactionLogEntries,
} from '../db/session.js'

const SessionContext = createContext(null)

const EMPTY_HYGIENE = { previousHealth: {}, lastVisitAt: null, lastScanAt: null }

function rawFromItems(list) {
  return list.map((it) => ({
    url: it.url,
    title: it.title,
    addedAt: it.addedAt,
    folder: it.folder,
    tags: it.tags,
    chromeId: it.chromeId,
    chromeParentId: it.chromeParentId,
    chromeIndex: it.chromeIndex,
    lastVisitAt: it.lastVisitAt,
    neverOpened: it.neverOpened,
    status: it.status === 'inbox' ? undefined : it.status,
  }))
}

export function SessionProvider({ children }) {
  const [items, setItems] = useState([])
  const [startedAt, setStartedAt] = useState(null)
  const [sourceName, setSourceName] = useState('')
  const [sourceFormat, setSourceFormat] = useState('')
  const [chromeTree, setChromeTree] = useState(null)
  const [chromeFolders, setChromeFolders] = useState([])
  const [backups, setBackups] = useState([])
  const [changeLog, setChangeLog] = useState([])
  const [chromeTransaction, setChromeTransaction] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingImport, setPendingImport] = useState(null)
  const [sittingLength, setSittingLengthState] = useState(() => loadSittingLength())
  const [hygiene, setHygiene] = useState(EMPTY_HYGIENE)
  const [extensionCaps, setExtensionCaps] = useState({ live: false, history: false, fetch: false })
  const [pendingApplyId, setPendingApplyId] = useState(null)
  const [pendingMutation, setPendingMutation] = useState(null)
  const [scanProgress, setScanProgress] = useState(null)
  const scanCancelRef = useRef(false)
  const itemsRef = useRef(items)
  itemsRef.current = items

  const setSittingLength = useCallback((value) => {
    const next = SITTING_OPTIONS.includes(value) ? value : loadSittingLength()
    setSittingLengthState(saveSittingLength(next))
  }, [])

  useEffect(() => {
    let alive = true
    loadAll()
      .then((data) => {
        if (!alive) return
        setItems([...data.items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))
        setStartedAt(data.startedAt)
        setSourceName(data.sourceName)
        setSourceFormat(data.sourceFormat)
        setChromeTree(data.chromeTree)
        setChromeFolders(data.chromeFolders || [])
        setBackups(data.backups || [])
        setChangeLog(data.changeLog || [])
        setChromeTransaction(data.chromeTransaction || null)
        setHygiene(data.hygiene || EMPTY_HYGIENE)
        setPendingApplyId(data.pendingApplyId || null)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const applyLoaded = useCallback((nextItems, nextMeta) => {
    setItems(nextItems)
    setStartedAt(nextMeta.startedAt)
    setSourceName(nextMeta.sourceName)
    setSourceFormat(nextMeta.sourceFormat)
    setChromeTree(nextMeta.chromeTree || null)
    setChromeFolders(nextMeta.chromeFolders || [])
    setBackups(nextMeta.backups || [])
    setChangeLog(nextMeta.changeLog || [])
    setChromeTransaction(nextMeta.chromeTransaction || null)
    setHygiene(nextMeta.hygiene || EMPTY_HYGIENE)
  }, [])

  const importText = useCallback(async (name, text, { mode = 'replace' } = {}) => {
    setError('')
    if (name.toLowerCase().endsWith('.json') || text.trim().startsWith('{')) {
      try {
        const data = parseSessionJson(text)
        const nextItems = data.items
        const nextMeta = {
          startedAt: data.meta?.startedAt || new Date().toISOString(),
          sourceName: data.meta?.sourceName || name,
          sourceFormat: data.meta?.sourceFormat || 'session-json',
          chromeTree: data.meta?.chromeTree || null,
          chromeFolders: data.meta?.chromeFolders || [],
          backups: data.meta?.backups || [],
          changeLog: data.meta?.changeLog || [],
        }
        await replaceAll(nextItems, nextMeta)
        applyLoaded(nextItems, nextMeta)
        setNotice(`Restored ${nextItems.length} links from a progress file.`)
        return { format: 'session-json', count: nextItems.length, skipped: 0, mode: 'replace' }
      } catch {
        // fall through to bookmark parse
      }
    }

    const parsed = parseBookmarkFile(name, text)
    if (mode === 'merge' && itemsRef.current.length) {
      const result = await addItemsRef.current(rawFromItems(parsed.items))
      return { format: parsed.format, ...result, mode: 'merge', warnings: parsed.warnings }
    }

    const nextMeta = {
      startedAt: new Date().toISOString(),
      sourceName: name,
      sourceFormat: parsed.format,
      chromeTree: null,
      chromeFolders: [],
    }
    await replaceAll(parsed.items, nextMeta)
    applyLoaded(parsed.items, nextMeta)
    setNotice(`Imported ${parsed.items.length} links. This is a copy — Chrome is unchanged.`)
    return { format: parsed.format, count: parsed.items.length, skipped: 0, warnings: parsed.warnings, mode: 'replace' }
  }, [applyLoaded])

  const importItems = useCallback(async (raw, meta = {}, { mode = 'replace' } = {}) => {
    setError('')
    if (mode === 'merge' && itemsRef.current.length) {
      const result = await addItemsRef.current(raw)
      if (meta.chromeTree) {
        await persistMeta('chromeTree', meta.chromeTree)
        await persistMeta('chromeFolders', meta.chromeFolders || [])
        setChromeTree(meta.chromeTree)
        setChromeFolders(meta.chromeFolders || [])
      }
      return { ...result, mode: 'merge' }
    }
    const { items: nextItems } = itemsFromRaw(raw)
    if (!nextItems.length) throw new Error('No links found.')
    const nextMeta = {
      startedAt: new Date().toISOString(),
      sourceName: meta.sourceName || 'browser',
      sourceFormat: meta.sourceFormat || 'browser',
      chromeTree: meta.chromeTree || null,
      chromeFolders: meta.chromeFolders || [],
    }
    await replaceAll(nextItems, nextMeta)
    applyLoaded(nextItems, nextMeta)
    const viaChrome = nextItems.some((it) => it.chromeId)
    setNotice(
      viaChrome
        ? `Imported ${nextItems.length} Chrome bookmarks. Decide first — nothing is deleted until you apply.`
        : `Imported ${nextItems.length} links.`,
    )
    return { count: nextItems.length, skipped: 0, mode: 'replace' }
  }, [applyLoaded])

  const addItems = useCallback(async (raw) => {
    setError('')
    const existing = itemsRef.current
    const seen = new Set(existing.map((it) => normalizeUrl(it.url)))
    const start = existing.reduce((m, it) => Math.max(m, it.order ?? 0), -1) + 1
    const { items: incoming } = itemsFromRaw(raw, start)
    const fresh = incoming.filter((it) => {
      const key = normalizeUrl(it.url)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    const skipped = incoming.length - fresh.length
    if (!fresh.length) {
      if (!existing.length) throw new Error('No new links to add.')
      setNotice(`No new links. Skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}.`)
      return { count: 0, skipped }
    }
    if (!existing.length) {
      const nextMeta = {
        startedAt: new Date().toISOString(),
        sourceName: 'added',
        sourceFormat: 'add',
      }
      await replaceAll(fresh, nextMeta)
      applyLoaded(fresh, nextMeta)
      setNotice(`Added ${fresh.length}${skipped ? ` · skipped ${skipped} duplicates` : ''}.`)
      return { count: fresh.length, skipped }
    }
    const next = [...existing, ...fresh]
    await persistItems(fresh)
    setItems(next)
    setNotice(`Added ${fresh.length}${skipped ? ` · skipped ${skipped} duplicates` : ''}.`)
    return { count: fresh.length, skipped }
  }, [applyLoaded])

  const addItemsRef = useRef(addItems)
  addItemsRef.current = addItems

  const decide = useCallback(async (id, status) => {
    const current = itemsRef.current.find((it) => it.id === id)
    if (!current || current.status === status) return
    const next = { ...current, status }
    await persistItem(next)
    await pushUndo({ id, from: current.status, to: status })
    setItems((prev) => prev.map((it) => (it.id === id ? next : it)))
  }, [])

  const decideMany = useCallback(async (ids, status) => {
    const idSet = new Set(ids)
    const snapshot = []
    const updated = []
    const next = itemsRef.current.map((it) => {
      if (!idSet.has(it.id) || it.status === status) return it
      snapshot.push({ id: it.id, from: it.status, to: status })
      const changed = { ...it, status }
      updated.push(changed)
      return changed
    })
    if (!snapshot.length) return 0
    await persistItems(updated)
    await pushUndo({ batch: snapshot })
    setItems(next)
    return snapshot.length
  }, [])

  const skipToEnd = useCallback(async (id) => {
    const current = itemsRef.current
    const i = current.findIndex((it) => it.id === id)
    if (i < 0) return
    const max = current.reduce((m, it) => Math.max(m, it.order ?? 0), 0)
    const moved = { ...current[i], order: max + 1 }
    const next = current.slice()
    next.splice(i, 1)
    next.push(moved)
    await persistItem(moved)
    setItems(next)
  }, [])

  const bringToFront = useCallback(async (ids) => {
    const idList = [...ids]
    if (!idList.length) return
    const current = itemsRef.current
    const min = current.reduce((m, it) => Math.min(m, it.order ?? 0), 0)
    const rank = new Map(idList.map((id, i) => [id, min - idList.length + i]))
    const updated = []
    const next = current.map((it) => {
      if (!rank.has(it.id)) return it
      const changed = { ...it, order: rank.get(it.id) }
      updated.push(changed)
      return changed
    })
    next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    await persistItems(updated)
    setItems(next)
  }, [])

  const undo = useCallback(async () => {
    const entry = await popUndo()
    if (!entry) return false
    if (entry.batch) {
      const map = new Map(entry.batch.map((b) => [b.id, b.from]))
      const restored = itemsRef.current
        .filter((it) => map.has(it.id))
        .map((it) => ({ ...it, status: map.get(it.id) }))
      await persistItems(restored)
      setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, status: map.get(it.id) } : it)))
      return true
    }
    const current = itemsRef.current.find((it) => it.id === entry.id)
    if (!current) return false
    const restored = { ...current, status: entry.from }
    await persistItem(restored)
    setItems((prev) => prev.map((it) => (it.id === entry.id ? restored : it)))
    return true
  }, [])

  const reset = useCallback(async () => {
    await clearAll()
    setItems([])
    setStartedAt(null)
    setSourceName('')
    setSourceFormat('')
    setChromeTree(null)
    setChromeFolders([])
    setBackups([])
    setChangeLog([])
    setChromeTransaction(null)
    setError('')
    setNotice('')
    setPendingImport(null)
    setHygiene(EMPTY_HYGIENE)
    setPendingApplyId(null)
    setPendingMutation(null)
  }, [])

  const ingestChromeResult = useCallback(async (res) => {
    const tx = res?.backup
    if (tx?.id) {
      await persistMeta('chromeTransaction', tx)
      setChromeTransaction(tx)
      if (tx.tree) {
        const nextBackups = await pushBackup(tx)
        setBackups(nextBackups)
      }
      const restore = res.restored != null || Boolean(tx.restoreState)
      const log = transactionLogEntries(tx, { restore })
      if (log.length) {
        const nextLog = await pushChangeLog(log)
        setChangeLog(nextLog)
      }
      if (isInflightTransaction(tx)) {
        await persistMeta('pendingApplyId', tx.id)
        setPendingApplyId(tx.id)
      } else {
        await persistMeta('pendingApplyId', null)
        setPendingApplyId(null)
      }
    }
    if (res?.liveItems) {
      const next = reconcileItems(itemsRef.current, res.liveItems, res.idMap || {})
      await persistItems(next)
      setItems(next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))
    }
    return tx
  }, [])

  const recordBackup = useCallback(async (backup) => ingestChromeResult({ backup }), [ingestChromeResult])

  const queueApplyId = useCallback(async (id) => {
    await persistMeta('pendingApplyId', id)
    setPendingApplyId(id)
    return id
  }, [])

  const reconnectChrome = useCallback(async () => {
    const live = await pingExtension()
    if (!live?.ok) {
      setPendingMutation(null)
      return live
    }
    setPendingMutation(live.pendingMutation || null)
    setExtensionCaps({
      live: true,
      history: Boolean(live.permissions?.history),
      fetch: Boolean(live.permissions?.fetch),
    })
    if (live.transaction?.id) {
      await ingestChromeResult({
        backup: live.transaction,
        liveItems: live.liveItems,
        idMap: live.transaction.idMap,
      })
    }
    if (live.pendingMutation?.transactionId) {
      await persistMeta('pendingApplyId', live.pendingMutation.transactionId)
      setPendingApplyId(live.pendingMutation.transactionId)
    }
    return live
  }, [ingestChromeResult])

  useEffect(() => {
    if (loading) return undefined
    reconnectChrome().catch(() => {})
    return undefined
  }, [loading, reconnectChrome])

  const ingestRef = useRef(ingestChromeResult)
  ingestRef.current = ingestChromeResult

  useEffect(() => {
    function onMessage(event) {
      if (!isTrustedPageMessage(event)) return
      const data = event.data
      if (!data || data.source !== EXT_SOURCE || data.type !== 'result') return
      if (data.awaitingConfirm) {
        setPendingMutation({
          type: data.action || 'apply',
          transactionId: data.transactionId || null,
          queuedAt: Date.now(),
          count: data.count,
        })
        return
      }
      if (isMutationOutcome(data) || data.ok === false) {
        setPendingMutation(null)
        if (isMutationOutcome(data)) ingestRef.current(data)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const refreshCaps = useCallback(async () => {
    const res = await pingExtension()
    const next = {
      live: Boolean(res?.ok),
      history: Boolean(res?.permissions?.history),
      fetch: Boolean(res?.permissions?.fetch),
    }
    setExtensionCaps(next)
    return next
  }, [])

  const pullVisits = useCallback(async () => {
    const caps = await refreshCaps()
    if (!caps.live) throw new Error('Extension did not answer. Install or reload Graveyard, then refresh this tab.')
    const current = itemsRef.current.filter((it) => it.url)
    // Only items we have no verdict for. Chrome's own last-opened date can
    // mark an item opened, but never "never opened", so those stay null here
    // until visit history answers for them.
    const missing = current.filter((it) => it.lastVisitAt == null && it.neverOpened == null)
    if (!missing.length) {
      const nextHygiene = { ...hygiene, lastVisitAt: new Date().toISOString() }
      await persistMeta('hygiene', nextHygiene)
      setHygiene(nextHygiene)
      return { fromBookmarks: true }
    }
    if (!caps.history) {
      throw new Error('Never-opened needs visit history. Open the Graveyard popup and click Allow visit history.')
    }
    for (let i = 0; i < missing.length; i += 80) {
      const batch = missing.slice(i, i + 80)
      let res
      try {
        res = await askVisits(batch.map((it) => it.url))
      } catch (err) {
        if (/permission-needed/.test(err.message || '')) {
          throw new Error('Open the Graveyard toolbar popup and click Allow visit history.')
        }
        throw err
      }
      const byUrl = new Map((res.visits || []).map((row) => [row.url, row]))
      const updated = []
      const next = itemsRef.current.map((it) => {
        const row = byUrl.get(it.url)
        if (!row) return it
        const changed = {
          ...it,
          lastVisitAt: row.lastVisitAt,
          neverOpened: row.neverOpened,
          visitCount: row.visitCount,
        }
        updated.push(changed)
        return changed
      })
      if (updated.length) {
        await persistItems(updated)
        setItems(next)
        itemsRef.current = next
      }
    }
    const nextHygiene = { ...hygiene, lastVisitAt: new Date().toISOString() }
    await persistMeta('hygiene', nextHygiene)
    setHygiene(nextHygiene)
    return true
  }, [hygiene, refreshCaps])

  const scanLinks = useCallback(async () => {
    const caps = await refreshCaps()
    if (!caps.live) throw new Error('Extension did not answer. Install or reload Graveyard, then refresh this tab.')
    if (!caps.fetch) {
      throw new Error('Open the Graveyard toolbar popup and click Allow dead-link checks. Chrome will ask once.')
    }
    scanCancelRef.current = false
    const previousHealth = snapshotHealth(itemsRef.current)
    const current = itemsRef.current.filter((it) => it.url && /^https?:/i.test(it.url))
    const startedAt = Date.now()
    setScanProgress({ checked: 0, total: current.length, startedAt })
    try {
      for (let i = 0; i < current.length; i += 12) {
      if (scanCancelRef.current) break
      const batch = current.slice(i, i + 12)
      let res
      try {
        res = await askHealth(batch.map((it) => it.url))
      } catch (err) {
        if (/permission-needed/.test(err.message || '')) {
          throw new Error('Open the Graveyard toolbar popup and click Allow dead-link checks.')
        }
        throw err
      }
      const byUrl = new Map((res.results || []).map((row) => [row.url, row]))
      const updated = []
      const next = itemsRef.current.map((it) => {
        const row = byUrl.get(it.url)
        if (!row) return it
        const changed = {
          ...it,
          health: row.health,
          healthAt: row.checkedAt,
          healthReason: row.reason || '',
          healthStatus: row.status || null,
          healthFinalUrl: row.finalUrl || null,
        }
        updated.push(changed)
        return changed
      })
      if (updated.length) {
        await persistItems(updated)
        setItems(next)
        itemsRef.current = next
      }
        setScanProgress({ checked: Math.min(i + batch.length, current.length), total: current.length, startedAt })
      }
      const nextHygiene = {
        previousHealth,
        lastScanAt: new Date().toISOString(),
        lastVisitAt: hygiene.lastVisitAt || null,
      }
      await persistMeta('hygiene', nextHygiene)
      setHygiene(nextHygiene)
      return true
    } finally {
      setScanProgress(null)
    }
  }, [hygiene.lastVisitAt, refreshCaps])

  const report = useMemo(() => (items.length ? buildReport(items) : null), [items])
  const counts = useMemo(() => countsByStatus(items), [items])
  const inbox = useMemo(() => items.filter((it) => it.status === 'inbox'), [items])
  const soon = useMemo(() => items.filter((it) => it.status === 'soon'), [items])
  const keep = useMemo(() => items.filter((it) => it.status === 'keep'), [items])
  const opened = useMemo(() => items.filter((it) => it.status === 'opened'), [items])
  const deleted = useMemo(() => items.filter((it) => it.status === 'deleted'), [items])
  const chromeConnected = useMemo(() => items.some((it) => it.chromeId), [items])

  const value = {
    items,
    inbox,
    soon,
    keep,
    opened,
    deleted,
    report,
    counts,
    startedAt,
    sourceName,
    sourceFormat,
    chromeTree,
    chromeFolders,
    backups,
    changeLog,
    chromeTransaction,
    chromeConnected,
    loading,
    error,
    setError,
    notice,
    setNotice,
    pendingImport,
    setPendingImport,
    sittingLength,
    setSittingLength,
    importText,
    importItems,
    addItems,
    decide,
    decideMany,
    skipToEnd,
    bringToFront,
    undo,
    reset,
    recordBackup,
    ingestChromeResult,
    pendingApplyId,
    pendingMutation,
    queueApplyId,
    reconnectChrome,
    cancelScan: async () => {
      scanCancelRef.current = true
      try {
        await cancelHealthScan()
      } catch {
        /* extension may be idle */
      }
    },
    hygiene,
    extensionCaps,
    scanProgress,
    refreshCaps,
    pullVisits,
    scanLinks,
  }

  // Routes that bounce when items=[] must not paint before IndexedDB restores.
  return <SessionContext.Provider value={value}>{loading ? null : children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
