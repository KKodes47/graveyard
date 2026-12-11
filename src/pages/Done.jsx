import { useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { useSession } from '../store/SessionContext.jsx'
import { formatDuration, formatNumber, formatYear } from '../lib/format.js'
import { downloadText, toCsv, toNetscapeHtml, toSessionJson } from '../lib/export.js'
import { downloadCanvas, drawCertificate } from '../lib/certificate.js'

export default function Done() {
  const { items, counts, report, startedAt, sourceName, sourceFormat, chromeTree, chromeFolders, backups, changeLog, reset, chromeConnected, sittingLength } =
    useSession()
  const canvasRef = useRef(null)
  const [confirmClear, setConfirmClear] = useState(false)
  if (!items.length) return <Navigate to="/" replace />

  const survivors = items.filter((it) => it.status === 'keep' || it.status === 'soon' || it.status === 'opened')
  const leftover = items.filter((it) => it.status === 'inbox')
  const elapsed = startedAt ? Date.now() - new Date(startedAt).getTime() : 0

  function exportSurvivors(format) {
    if (format === 'html') {
      downloadText('graveyard-survivors.html', toNetscapeHtml(survivors), 'text/html')
    } else {
      downloadText('graveyard-survivors.csv', toCsv(survivors), 'text/csv')
    }
  }

  function exportProgress() {
    downloadText(
      'graveyard-progress.json',
      toSessionJson(items, { startedAt, sourceName, sourceFormat, chromeTree, chromeFolders, backups, changeLog }),
      'application/json',
    )
  }

  function saveCard() {
    const canvas = canvasRef.current
    if (!canvas || !report) return
    drawCertificate(canvas, {
      buried: counts.deleted,
      kept: counts.keep,
      soon: counts.soon,
      opened: counts.opened,
      oldest: report.oldest,
      newest: report.newest,
      elapsedMs: elapsed,
      total: counts.total,
    })
    downloadCanvas(canvas, 'graveyard-certificate.png')
  }


  return (
    <div>
      <section className="certificate">
        <div className="label">{counts.remaining ? 'Light coming back' : 'The light came back'}</div>
        <h1>
          {counts.remaining
            ? `${formatNumber(counts.resolved)} decided`
            : `Cleared ${formatNumber(counts.deleted)}`}
        </h1>
        <div className="span">
          {formatYear(report.oldest)}–{formatYear(report.newest)}
        </div>
        <p className="fine">
          Deleted {formatNumber(counts.deleted)} · Later {formatNumber(counts.soon)} · Kept{' '}
          {formatNumber(counts.keep)} · Opened {formatNumber(counts.opened)} · {formatDuration(elapsed)}
        </p>
        <p className="fine">
          Started with {formatNumber(counts.total)}.
          {counts.remaining ? ` ${formatNumber(counts.remaining)} still waiting.` : ''} File never left
          this browser.
        </p>
      </section>

      <p className="privacy">
        {chromeConnected
          ? 'Delete in Graveyard is still a plan. Review and Apply to change Chrome, or download keepers as HTML.'
          : leftover.length
            ? 'Come back anytime — this browser still has the leftover pile.'
            : 'Import the downloaded HTML into Chrome or Firefox if you want the keepers back in the browser.'}
      </p>

      <div className="row-btns">
        {counts.remaining > 0 && (
          <Link className="btn btn-primary" to="/clean">
            Clear {sittingLength} bookmarks
          </Link>
        )}
        {chromeConnected && (
          <Link className="btn btn-primary" to="/apply">
            Review Chrome changes
          </Link>
        )}
        <button className="ghost" type="button" onClick={() => exportSurvivors('html')}>
          Download what you kept
        </button>
        <button className="ghost" type="button" onClick={saveCard}>
          Download the card
        </button>
        <button className="ghost" type="button" onClick={exportProgress}>
          Save progress file
        </button>
        <button className="ghost btn-danger" type="button" onClick={() => setConfirmClear(true)}>
          Clear this device
        </button>
      </div>
      <canvas ref={canvasRef} hidden />
      {confirmClear && (
        <ConfirmDialog
          title="Clear this device?"
          body="This wipes the local pile and backups on this browser. Chrome is not changed unless you already applied."
          confirmLabel="Clear this device"
          danger
          onCancel={() => setConfirmClear(false)}
          onConfirm={async () => {
            await reset()
            setConfirmClear(false)
          }}
        />
      )}
    </div>
  )
}
