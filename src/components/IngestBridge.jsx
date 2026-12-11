import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isTrustedPageMessage } from '../lib/extension.js'
import { useSession } from '../store/SessionContext.jsx'

export const EXT_SOURCE = 'graveyard-extension'
export const PENDING_KEY = 'graveyard-pending'

export default function IngestBridge() {
  const { loading, addItems, importItems, items, setPendingImport, setError } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const handledQuery = useRef('')
  const handledPayload = useRef('')

  useEffect(() => {
    if (loading) return

    async function fromQuery() {
      const params = new URLSearchParams(location.search)
      const add = params.get('add')
      if (!add) return
      const key = `${add}|${params.get('title') || ''}`
      if (handledQuery.current === key) return
      handledQuery.current = key
      try {
        await addItems([{ url: add, title: params.get('title') || '' }])
        navigate('/clean', { replace: true })
      } catch (err) {
        setError(err.message || 'Could not add that link.')
        navigate('/', { replace: true })
      }
    }

    fromQuery()
  }, [addItems, loading, location.search, navigate, setError])

  // The extension hands work over by postMessage. Keep that listener mounted
  // for the whole session: re-registering it on every render would open a
  // window where a delivery lands with nobody listening. Everything the
  // handler needs is read through a ref instead of the effect's deps.
  const takeRef = useRef(null)
  takeRef.current = async function take(data) {
    if (!data || data.source !== EXT_SOURCE || !Array.isArray(data.items)) return
    if (loading) {
      // Park it until the session is restored, then fromStorage() picks it up.
      try {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify(data))
      } catch {
        /* ignore quota */
      }
      return
    }
    const key = `${data.type}:${data.items.length}:${data.items[0]?.url || ''}:${data.items[0]?.chromeId || ''}`
    if (handledPayload.current === key) return
    handledPayload.current = key
    try {
      sessionStorage.removeItem(PENDING_KEY)
      const meta = {
        sourceName: data.type === 'import' ? 'Chrome bookmarks' : 'Chrome tab',
        sourceFormat: 'extension',
        chromeTree: data.tree || null,
        chromeFolders: data.folders || [],
      }
      if (data.type === 'import') {
        if (items.length) {
          setPendingImport({ kind: 'items', items: data.items, meta })
          navigate('/', { replace: true })
          return
        }
        await importItems(data.items, meta)
        navigate('/report')
      } else if (data.type === 'add') {
        await addItems(data.items)
        navigate('/clean')
      }
    } catch (err) {
      handledPayload.current = ''
      setError(err.message || 'Extension import failed.')
      navigate('/')
    }
  }

  const readPendingRef = useRef(null)
  readPendingRef.current = function fromStorage() {
    try {
      const raw = sessionStorage.getItem(PENDING_KEY)
      if (raw) takeRef.current(JSON.parse(raw))
    } catch {
      sessionStorage.removeItem(PENDING_KEY)
    }
  }

  useEffect(() => {
    function onMessage(event) {
      if (!isTrustedPageMessage(event)) return
      takeRef.current(event.data)
    }

    // Same-tab writes never fire a storage event, so this only covers a
    // hand-off parked by another tab on this origin.
    function onStorage(event) {
      if (event.storageArea !== sessionStorage) return
      if (event.key !== PENDING_KEY && event.key !== null) return
      readPendingRef.current()
    }

    // The safety net for a postMessage that arrived while this tab was
    // backgrounded or mid-navigation: the payload is still in sessionStorage,
    // so re-read it whenever the tab comes back to the foreground.
    function onVisible() {
      if (document.visibilityState === 'visible') readPendingRef.current()
    }

    window.addEventListener('message', onMessage)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  // Drain anything parked while the session was still loading.
  useEffect(() => {
    if (!loading) readPendingRef.current()
  }, [loading])

  return null
}
