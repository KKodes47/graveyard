import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AddLinks from '../components/AddLinks.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import DropZone from '../components/DropZone.jsx'
import SittingPicker from '../components/SittingPicker.jsx'
import Steps from '../components/Steps.jsx'
import { useSession } from '../store/SessionContext.jsx'
import { formatNumber } from '../lib/format.js'

export default function Home() {
  const { importText, setPendingImport, setError, error, counts, items, reset, chromeConnected, sittingLength, setSittingLength, extensionCaps } = useSession()
  const [busy, setBusy] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const navigate = useNavigate()

  async function runImport(file, mode = 'replace') {
    setBusy(true)
    setError('')
    try {
      const text = await file.text()
      await importText(file.name, text, { mode })
      navigate('/report')
    } catch (err) {
      setError(err.message || 'Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  async function handleFile(file) {
    if (!file) return
    if (items.length) {
      const text = await file.text()
      setPendingImport({ kind: 'text', name: file.name, text })
      return
    }
    await runImport(file, 'replace')
  }

  async function loadSample() {
    if (items.length) {
      setBusy(true)
      try {
        const res = await fetch('/sample-bookmarks.html')
        const text = await res.text()
        setPendingImport({ kind: 'text', name: 'sample-bookmarks.html', text })
      } catch (err) {
        setError(err.message || 'Could not load the sample.')
      } finally {
        setBusy(false)
      }
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/sample-bookmarks.html')
      const text = await res.text()
      await importText('sample-bookmarks.html', text)
      navigate('/report')
    } catch (err) {
      setError(err.message || 'Could not load the sample.')
    } finally {
      setBusy(false)
    }
  }

  if (items.length > 0) {
    return (
      <div className="hero">
        <Steps current={counts.remaining ? 3 : 3} />
        <p className="kicker">Stones still standing</p>
        <h1>Welcome back. Let’s clear the easiest {sittingLength}.</h1>
        <p className="lede">
          {formatNumber(counts.remaining)} left to decide · {formatNumber(counts.resolved)} already
          done. Pick up where you left off.
        </p>
        <p className="privacy">
          {chromeConnected
            ? 'This is still a copy until you Apply to Chrome. Everything is backed up first.'
            : 'This is a copy of your bookmarks. Chrome does not change until you export keepers and re-import them — or apply with the extension.'}{' '}
          <Link to="/privacy">Privacy</Link>
          {' · '}
          <Link to="/support">Support</Link>
        </p>
        {error && (
          <div className="error" data-testid="error" role="alert">
            {error}
          </div>
        )}
        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <Link className="btn btn-primary" to="/clean">
            Clear {sittingLength} bookmarks
          </Link>
          <Link className="ghost" to="/report">
            See the pile
          </Link>
          <Link className="ghost" to="/digest">
            Bookmark health
          </Link>
          {chromeConnected && (
            <Link className="ghost" to="/apply">
              Review Chrome changes
            </Link>
          )}
          <button className="ghost" type="button" onClick={() => setConfirmReset(true)}>
            Start over
          </button>
        </div>
        <SittingPicker value={sittingLength} onChange={setSittingLength} />
        <details className="more">
          <summary>Add more links</summary>
          <AddLinks busy={busy} setBusy={setBusy} />
          <DropZone onFile={handleFile} busy={busy} />
        </details>
        {confirmReset && (
          <ConfirmDialog
            title="Start over?"
            body="This clears the pile on this device. Chrome bookmarks are not changed."
            confirmLabel="Clear the pile"
            danger
            onCancel={() => setConfirmReset(false)}
            onConfirm={async () => {
              await reset()
              setConfirmReset(false)
            }}
          />
        )}
      </div>
    )
  }

  const extReady = extensionCaps.live

  return (
    <div className="hero">
      <Steps current={1} />
      <p className="kicker">A list of stones to take down</p>
      <h1>Clean the links you saved.</h1>
      <p className="lede">
        Review a copy of your bookmarks and export a cleaner library. Take one stone down at a time.
        Nothing is uploaded. Chrome does not change until you Apply.
      </p>
      <p className="privacy" data-testid="desktop-apply-note">
        Sorting works on a phone. Applying deletes to Chrome needs the desktop extension.
      </p>

      {error && (
        <div className="error" data-testid="error" role="alert">
          {error}
        </div>
      )}

      <section className="card install-card" data-testid="chrome-onboarding">
        <h2>Start with the Chrome extension</h2>
        <p className="muted-copy">
          Chrome will not let a website read bookmarks. Install Graveyard, open the toolbar popup, and
          click <strong>Import bookmarks and open Graveyard</strong>. After you decide, Apply writes
          approved deletes — the last confirm is in that popup.
        </p>
        <p className="privacy">
          {extReady
            ? 'The extension is connected to this tab. Open the toolbar popup to import.'
            : 'In Chrome, open chrome://extensions, turn on Developer mode, click Load unpacked and pick the extension folder. Then refresh this tab.'}
        </p>
      </section>

      <DropZone onFile={handleFile} busy={busy}>
        <button className="ghost" type="button" onClick={loadSample} disabled={busy}>
          Try a 40-item sample
        </button>
      </DropZone>

      <details className="more">
        <summary>Paste URLs or use the bookmarklet</summary>
        <p className="muted-copy">
          File drop and paste still work without the extension. They cannot change Chrome — those items
          have no Chrome IDs. Drag + Graveyard to your bookmarks bar to save the current page.
        </p>
        <AddLinks busy={busy} setBusy={setBusy} />
      </details>

      <p className="privacy">
        Your file stays on this device. No account, no server. Delete here does not change Chrome
        until you apply.{' '}
        <Link to="/privacy">Privacy</Link>
        {' · '}
        <Link to="/support">Support</Link>
      </p>
    </div>
  )
}
