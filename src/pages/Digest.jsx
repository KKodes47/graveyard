import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useSession } from '../store/SessionContext.jsx'
import { buildDigest, scanEta } from '../lib/digest.js'
import { formatNumber } from '../lib/format.js'

export default function Digest() {
  const { items, hygiene, pullVisits, scanLinks, cancelScan, refreshCaps, extensionCaps, sittingLength, scanProgress } = useSession()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const digest = useMemo(
    () => buildDigest(items, { previousHealth: hygiene.previousHealth || {} }),
    [items, hygiene.previousHealth],
  )

  useEffect(() => {
    refreshCaps().catch(() => {})
  }, [refreshCaps])

  if (!items.length) return <Navigate to="/" replace />

  async function run(kind) {
    setBusy(kind)
    setError('')
    try {
      if (kind === 'visits') await pullVisits()
      else await scanLinks()
    } catch (err) {
      setError(err.message || 'Could not run that check.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div>
      <p className="kicker">Ongoing hygiene</p>
      <h1 style={{ fontSize: 40, marginTop: 0 }}>Bookmark health check</h1>
      <p className="lede">
        {digest.diedThisMonth
          ? `${formatNumber(digest.diedThisMonth)} of your bookmarks look newly dead.`
          : digest.gone
            ? `${formatNumber(digest.gone)} look gone.`
            : 'No dead-link scan yet.'}{' '}
        {digest.neverOpened3y
          ? `${formatNumber(digest.neverOpened3y)} you’ve never opened in 3 years.`
          : digest.neverOpened
            ? `${formatNumber(digest.neverOpened)} you’ve never opened.`
            : 'Optional visit history (from the popup) can find bookmarks with no visits. Chrome’s last-opened date only records opens from the bookmarks menu.'}
      </p>
      <p className="privacy">
        Checks run from the extension on this computer. Dead-link checks contact each bookmarked site and never
        delete. Uncertain and blocked are not treated as gone. Share links only include a count and year span.
      </p>
      {error && (
        <div className="error" data-testid="error" role="alert">
          {error}
        </div>
      )}
      {busy === 'scan' && scanProgress && (
        <p className="privacy" data-testid="scan-progress" role="status" aria-live="polite">
          Checking {formatNumber(scanProgress.checked)} of {formatNumber(scanProgress.total)}
          {scanProgress.total
            ? ` · ${scanEta(scanProgress).label}`
            : ''}
        </p>
      )}
      <div className="row-btns">
        <button className="btn btn-primary" type="button" disabled={Boolean(busy)} onClick={() => run('visits')}>
          {busy === 'visits' ? 'Reading history…' : 'Check never opened'}
        </button>
        <button className="ghost" type="button" disabled={Boolean(busy)} onClick={() => run('scan')}>
          {busy === 'scan' ? 'Checking links…' : 'Scan for dead links'}
        </button>
        {busy === 'scan' && (
          <button className="ghost" type="button" onClick={() => cancelScan()}>
            Cancel scan
          </button>
        )}
        <Link className="ghost" to="/clean">
          Clear {sittingLength} bookmarks
        </Link>
      </div>
      {!extensionCaps.fetch ? (
        <p className="privacy">
          Dead-link checks need site access, requested from the Graveyard popup when you scan — not at install.
        </p>
      ) : null}

      <div className="grid-2" style={{ marginTop: 28 }}>
        <section className="card">
          <h2>Dead and moved</h2>
          <div className="facts">
            <div>
              <span>Gone</span>
              <b>{formatNumber(digest.gone)}</b>
            </div>
            <div>
              <span>Moved</span>
              <b>{formatNumber(digest.moved)}</b>
            </div>
            <div>
              <span>Blocked / login</span>
              <b>{formatNumber(digest.blocked)}</b>
            </div>
            <div>
              <span>Uncertain</span>
              <b>{formatNumber(digest.uncertain)}</b>
            </div>
          </div>
          {digest.gone > 0 && (
            <Link className="quiet-link" to="/review?health=gone">
              Review gone links
            </Link>
          )}
          {digest.moved > 0 && (
            <Link className="quiet-link" to="/review?health=moved">
              Review moved links
            </Link>
          )}
        </section>
        <section className="card">
          <h2>Never opened</h2>
          <div className="facts">
            <div>
              <span>No visits</span>
              <b>{formatNumber(digest.neverOpened)}</b>
            </div>
            <div>
              <span>Quiet for 3 years</span>
              <b>{formatNumber(digest.neverOpened3y)}</b>
            </div>
          </div>
          {digest.neverOpened3y > 0 && (
            <Link className="quiet-link" to="/review?never=1&older=3">
              Review the quiet pile
            </Link>
          )}
        </section>
      </div>
    </div>
  )
}
