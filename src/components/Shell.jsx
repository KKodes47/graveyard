import { useEffect, useState } from 'react'
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import { useSession } from '../store/SessionContext.jsx'
import { formatNumber } from '../lib/format.js'
import { duplicateGroups } from '../lib/duplicates.js'
import ConfirmDialog from './ConfirmDialog.jsx'

export default function Shell({ children }) {
  const {
    counts,
    items,
    notice,
    setNotice,
    pendingImport,
    setPendingImport,
    importText,
    importItems,
    chromeConnected,
    deleted,
  } = useSession()
  const has = items.length > 0
  const cleared = counts.total ? counts.resolved / counts.total : 0
  const dupes = has ? duplicateGroups(items).length : 0
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const legal = location.pathname === '/privacy' || location.pathname === '/support'

  useEffect(() => {
    const root = document.documentElement
    const stage =
      cleared >= 1 ? 'dawn' : cleared >= 0.66 ? 'glow' : cleared >= 0.33 ? 'break' : cleared > 0 ? 'first' : 'night'
    root.dataset.light = stage
    root.style.setProperty('--cleared', cleared.toFixed(3))
    if (legal) root.dataset.legal = '1'
    else delete root.dataset.legal
    return () => {
      delete root.dataset.light
      delete root.dataset.legal
      root.style.removeProperty('--cleared')
    }
  }, [cleared, legal])

  async function commitPending(mode) {
    if (!pendingImport) return
    setBusy(true)
    try {
      if (pendingImport.kind === 'text') {
        await importText(pendingImport.name, pendingImport.text, { mode })
      } else {
        await importItems(pendingImport.items, pendingImport.meta, { mode })
      }
      setPendingImport(null)
      navigate('/report')
    } catch (err) {
      setNotice(err.message || 'Could not import.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="shell">
      <div className="horizon" aria-hidden="true" />
      <div className="moon" aria-hidden="true" />
      <header className="topbar">
        <Link to="/" className="wordmark">
          <img className="stone-mark" src="/stone.jpg" alt="" />
          Graveyard
        </Link>
        {has && (
          <nav className="nav">
            <NavLink to="/clean">Decide</NavLink>
            {dupes > 0 && (
              <NavLink to="/duplicates">Dupes {formatNumber(dupes)}</NavLink>
            )}
            <NavLink to="/soon">Later {counts.soon ? formatNumber(counts.soon) : ''}</NavLink>
            <NavLink to="/kept">Kept {counts.keep + counts.opened ? formatNumber(counts.keep + counts.opened) : ''}</NavLink>
            <NavLink to="/review">Search</NavLink>
            <NavLink to="/digest">Health</NavLink>
            {chromeConnected && (
              <NavLink to="/apply">Apply {deleted.length ? formatNumber(deleted.length) : ''}</NavLink>
            )}
            <NavLink to="/done">Finish</NavLink>
          </nav>
        )}
      </header>
      {notice && (
        <div className="notice" data-testid="notice" role="status" aria-live="polite">
          <span>{notice}</span>
          <button className="text-btn" type="button" onClick={() => setNotice('')} style={{ margin: 0 }}>
            Dismiss
          </button>
        </div>
      )}
      {children}
      <footer className="site-foot">
        <NavLink to="/privacy">Privacy</NavLink>
        <NavLink to="/support">Support</NavLink>
      </footer>
      {pendingImport && (
        <ConfirmDialog
          testId="import-mode"
          title="A pile is already here"
          body="Replace throws this session away. Merge adds only new URLs and keeps your decisions."
          cancelLabel="Cancel"
          onCancel={() => setPendingImport(null)}
          extra={
            <div className="row-btns" style={{ marginTop: 0 }}>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={() => commitPending('merge')}>
                Merge new links
              </button>
              <button className="btn btn-danger" type="button" disabled={busy} onClick={() => commitPending('replace')}>
                Replace pile
              </button>
            </div>
          }
        />
      )}
    </div>
  )
}
