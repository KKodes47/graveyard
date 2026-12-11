import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useSession } from '../store/SessionContext.jsx'
import { applyPayload, isInflightTransaction, resultFromTransaction, resultMessage, summarizeApply } from '../lib/chrome.js'
import { askExtension, pingExtension } from '../lib/extension.js'
import { downloadText, toSessionJson } from '../lib/export.js'
import { formatNumber } from '../lib/format.js'
import { ageLabel } from '../lib/url.js'

export default function Apply() {
  const {
    items,
    chromeFolders,
    backups,
    changeLog,
    chromeTransaction,
    ingestChromeResult,
    pendingApplyId,
    pendingMutation,
    queueApplyId,
    startedAt,
    sourceName,
    sourceFormat,
    chromeTree,
  } = useSession()
  const [removeEmpty, setRemoveEmpty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const reuseTx = isInflightTransaction(chromeTransaction)
  const awaitingConfirm = Boolean(pendingMutation)
  const shownResult = result || resultFromTransaction(chromeTransaction)

  if (!items.length) return <Navigate to="/" replace />

  const summary = summarizeApply(items, chromeFolders)
  const lastBackup = backups[backups.length - 1] || chromeTransaction
  const completed = chromeTransaction?.state === 'completed'
  const partial = chromeTransaction?.state === 'partial'
  const restored = chromeTransaction?.restoreState === 'completed'
  const failedCount = chromeTransaction?.failed?.length || 0
  const applyDisabled = busy || (summary.deletions.length === 0 && !partial)
  const restoreDisabled = busy || restored || !chromeTransaction?.completed?.length

  function downloadBackup(backup = lastBackup) {
    downloadText(
      'graveyard-chrome-backup.json',
      toSessionJson(items, {
        startedAt,
        sourceName,
        sourceFormat,
        chromeTree: backup?.tree || chromeTree,
        chromeFolders,
        backups,
        changeLog,
        chromeTransaction: backup,
      }),
      'application/json',
    )
  }

  async function apply({ retryFailed = false } = {}) {
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const live = await pingExtension()
      if (!live) throw new Error('Extension did not answer. Install or reload Graveyard, then refresh this tab.')
      const id = reuseTx
        ? chromeTransaction.id
        : pendingMutation?.transactionId ||
          (pendingApplyId && !completed && !restored ? pendingApplyId : null) ||
          crypto.randomUUID()
      await queueApplyId(id)
      const payload = applyPayload(items, chromeFolders, {
        removeEmpty,
        transactionId: id,
        retryFailed,
      })
      const res = await askExtension({ ...payload, type: 'apply' }, 8000)
      await ingestChromeResult(res)
      setResult(res)
    } catch (err) {
      setError(err.message || 'Could not apply to Chrome.')
    } finally {
      setBusy(false)
    }
  }

  async function restore(mode = 'operations') {
    setBusy(true)
    setError('')
    try {
      const live = await pingExtension()
      if (!live) throw new Error('Extension did not answer. Install or reload Graveyard, then refresh this tab.')
      const res = await askExtension(
        { type: 'restore', transactionId: chromeTransaction?.id, mode },
        8000,
      )
      await ingestChromeResult(res)
      setResult({ ...res, restored: res.restored || 0 })
    } catch (err) {
      setError(err.message || 'Could not restore Chrome bookmarks.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h1 style={{ fontSize: 40, marginTop: 0 }}>Apply to Chrome</h1>
      {!summary.connected ? (
        <p className="lede">
          This pile has no Chrome bookmark IDs. File drop and paste cannot change Chrome. Open Graveyard
          in the toolbar and import your bookmarks first.
        </p>
      ) : (
        <>
          <p className="lede">
            {formatNumber(summary.deletions.length)} bookmarks will be removed from Chrome.{' '}
            {formatNumber(summary.leave.length)} stay. {formatNumber(summary.undecided.length)} still
            undecided stay too. A verified backup is written before any delete. The last confirm is
            in the Graveyard extension popup.
          </p>
          {summary.undecided.length > 0 && (
            <p className="privacy">Undecided links are left untouched. Finish deciding or apply only the deletes you already made.</p>
          )}
        </>
      )}

      {chromeTransaction && (
        <p className="privacy" data-testid="tx-state">
          Transaction {chromeTransaction.id.slice(0, 8)} · {chromeTransaction.state}
          {chromeTransaction.restoreState ? ` · restore ${chromeTransaction.restoreState}` : ''}
          {completed && summary.deletions.length === 0 ? ' · This batch cannot run twice' : ''}
          {completed && summary.deletions.length > 0 ? ' · Next apply starts a new batch' : ''}
          {restored ? ' · Restore already completed' : ''}
        </p>
      )}

      {awaitingConfirm && (
        <p className="privacy" data-testid="awaiting-confirm" role="status" aria-live="polite">
          Confirm this in the Graveyard toolbar popup. Chrome will not change until you do.
        </p>
      )}
      {error && (
        <div className="error" data-testid="error" role="alert">
          {error}
        </div>
      )}
      {shownResult && !awaitingConfirm && (
        <div className="notice" data-testid="apply-result" role="status" aria-live="polite">
          {resultMessage(shownResult)}
        </div>
      )}

      {summary.connected && (
        <div className="row-btns">
          <label className="ghost" style={{ gap: 8 }}>
            <input type="checkbox" checked={removeEmpty} onChange={(e) => setRemoveEmpty(e.target.checked)} />
            Also remove {formatNumber(summary.empty.length)} empty folders
          </label>
          <button
            className="btn btn-primary"
            type="button"
            disabled={applyDisabled}
            onClick={() => apply({ retryFailed: partial })}
          >
            {partial ? `Retry failed (${formatNumber(failedCount || summary.deletions.length)})` : 'Review and apply'}
          </button>
          {chromeTransaction?.completed?.length > 0 && (
            <>
              <button className="ghost" type="button" disabled={restoreDisabled} onClick={() => restore('operations')}>
                Restore last Chrome backup
              </button>
              <button className="ghost" type="button" disabled={busy} onClick={() => restore('snapshot')}>
                Restore full snapshot
              </button>
              <button className="ghost" type="button" onClick={() => downloadBackup()}>
                Download backup
              </button>
            </>
          )}
        </div>
      )}

      <h2 style={{ fontSize: 22, marginTop: 28 }}>Proposed deletions</h2>
      {summary.deletions.length === 0 ? (
        <p className="empty">
          {completed ? 'These deletes were applied.' : 'Nothing marked Delete yet.'} <Link to="/clean">Keep deciding</Link>
        </p>
      ) : (
        <div className="list" data-testid="apply-deletions">
          {summary.deletions.map((item) => (
            <div className="list-row" key={item.id}>
              <div>
                <a href={item.url} target="_blank" rel="noreferrer">
                  {item.title}
                </a>
                <small>
                  {item.domain} · {ageLabel(item.addedAt)}
                  {item.folder ? ` · ${item.folder}` : ''}
                </small>
              </div>
            </div>
          ))}
        </div>
      )}

      {chromeTransaction?.failed?.length > 0 && (
        <>
          <h2 style={{ fontSize: 22, marginTop: 28 }}>Failed</h2>
          <div className="list" data-testid="apply-failed">
            {chromeTransaction.failed.map((entry) => (
              <div className="list-row" key={entry.chromeId}>
                <div>
                  <strong>{entry.title || entry.chromeId}</strong>
                  <small>{entry.error}</small>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {changeLog.length > 0 && (
        <>
          <h2 style={{ fontSize: 22, marginTop: 28 }}>Change log</h2>
          <div className="list">
            {changeLog.slice(-20).reverse().map((entry, i) => (
              <div className="list-row" key={`${entry.chromeId}-${i}`}>
                <div>
                  <strong>{entry.op}</strong>
                  <small>
                    {entry.title} · {entry.url}
                    {entry.at ? ` · ${entry.at}` : ''}
                  </small>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

    </div>
  )
}
