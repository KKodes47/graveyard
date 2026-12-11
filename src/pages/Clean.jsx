import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import DomainMark from '../components/DomainMark.jsx'
import SittingPicker from '../components/SittingPicker.jsx'
import Steps from '../components/Steps.jsx'
import { useSession } from '../store/SessionContext.jsx'
import { ageLabel } from '../lib/url.js'
import { formatNumber } from '../lib/format.js'

const ACTIONS = [
  { key: 'deleted', label: 'Delete', hint: 'Take this stone down', className: 'bury' },
  { key: 'soon', label: 'Later', hint: 'Set it aside', className: 'soon' },
  { key: 'keep', label: 'Keep', hint: 'This one can stay', className: 'keep' },
]

const LIFT_MS = 320

export default function Clean() {
  const { inbox, counts, items, decide, skipToEnd, undo, chromeConnected, sittingLength, setSittingLength } = useSession()
  const navigate = useNavigate()
  const current = inbox[0]
  const upcoming = inbox.slice(1, 5)
  const [lifting, setLifting] = useState(false)
  const [flash, setFlash] = useState(false)
  const [shown, setShown] = useState(null)
  const [sitting, setSitting] = useState(0)
  const [paused, setPaused] = useState(false)
  const busy = useRef(false)
  const stone = lifting && shown ? shown : current

  useEffect(() => {
    if (items.length && inbox.length === 0 && !lifting) navigate('/done')
  }, [inbox.length, items.length, lifting, navigate])

  async function takeDown(status) {
    if (!current || busy.current || paused) return
    busy.current = true
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!reduce) {
      setShown(current)
      setLifting(true)
      setFlash(true)
    }
    await decide(current.id, status)
    if (!reduce) await new Promise((resolve) => setTimeout(resolve, LIFT_MS))
    setLifting(false)
    setShown(null)
    window.setTimeout(() => setFlash(false), 500)
    const nextSitting = sitting + 1
    setSitting(nextSitting)
    if (nextSitting > 0 && nextSitting % sittingLength === 0) setPaused(true)
    busy.current = false
  }

  function openPreview() {
    if (!current) return
    window.open(current.url, '_blank', 'noopener,noreferrer')
  }

  const takeDownRef = useRef(takeDown)
  takeDownRef.current = takeDown
  const openPreviewRef = useRef(openPreview)
  openPreviewRef.current = openPreview

  useEffect(() => {
    function onKey(e) {
      if (e.target.closest?.('input, textarea')) return
      const k = e.key.toLowerCase()
      if (!current || paused) return
      if (k === '1' || k === 'd' || k === 'backspace') {
        e.preventDefault()
        takeDownRef.current('deleted')
      } else if (k === '2' || k === 's') {
        e.preventDefault()
        takeDownRef.current('soon')
      } else if (k === '3') {
        e.preventDefault()
        takeDownRef.current('keep')
      } else if (k === '4' || k === 'o' || k === 'enter') {
        e.preventDefault()
        openPreviewRef.current()
      } else if (k === 'u' || (k === 'z' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault()
        undo()
      } else if (k === '.' || k === 'x' || k === 'j' || k === 'arrowdown') {
        e.preventDefault()
        skipToEnd(current.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current, paused, skipToEnd, undo])

  if (!items.length) return <Navigate to="/" replace />

  const pct = counts.total ? Math.round((counts.resolved / counts.total) * 100) : 0
  const sittingDone = sitting % sittingLength

  return (
    <div className="decide">
      <Steps current={3} />
      <div className="progress">
        <div>
          <div className="nums">
            <em data-testid="remaining">{formatNumber(counts.remaining)}</em>
            <span className="progress-label"> left</span>
          </div>
          <div className="progress-sub">
            <span data-testid="resolved">{formatNumber(counts.resolved)}</span> of{' '}
            {formatNumber(counts.total)} taken down
            {sitting > 0 && !paused ? ` · this sitting ${sittingDone}/${sittingLength}` : ''}
          </div>
        </div>
        <div className="actions" style={{ margin: 0 }}>
          <button className="ghost" type="button" onClick={() => undo()}>
            Undo
          </button>
          <Link className="ghost" to="/done">
            Finish for now
          </Link>
        </div>
      </div>
      <SittingPicker value={sittingLength} onChange={setSittingLength} />
      <div className="meter" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="meter sitting-meter" aria-hidden="true">
        <i style={{ width: `${(sittingDone / sittingLength) * 100}%` }} />
      </div>

      {paused ? (
        <div className="sitting-pause" data-testid="sitting-pause">
          <p className="kicker">Light coming back</p>
          <h2>{sittingLength} taken down this sitting.</h2>
          <p className="lede">{formatNumber(counts.remaining)} still standing. Stop here or keep going.</p>
          <div className="actions" style={{ justifyContent: 'flex-start' }}>
            <button className="btn btn-primary" type="button" onClick={() => setPaused(false)}>
              Clear {sittingLength} more
            </button>
            <Link className="ghost" to="/done">
              Finish for now
            </Link>
          </div>
        </div>
      ) : !stone ? (
        <p className="empty">Nothing left to decide.</p>
      ) : (
        <>
          <p className="coach">
            One stone still standing. Take it down. Light comes back.
            {chromeConnected ? ' Delete is a plan — Chrome waits until you Apply.' : ' Delete here only changes the export until you Apply.'}
          </p>
          <div className={`plot ${flash ? 'flash' : ''}`}>
            <div className="plot-light" aria-hidden="true" />
            <article
              className={`focus-card stone-card ${lifting ? 'lifting' : ''}`}
              data-testid="item"
            >
              <DomainMark domain={stone.domain} />
              <div>
                <h2>{stone.title}</h2>
                <div className="meta">
                  <span>{stone.domain || 'unknown site'}</span>
                  <span>saved {ageLabel(stone.addedAt)}</span>
                  {stone.folder && <span>{stone.folder}</span>}
                  {stone.health && stone.health !== 'alive' && <span>{stone.health}</span>}
                  {stone.neverOpened && <span>never opened</span>}
                  {stone.lastVisitAt && <span>last opened {ageLabel(stone.lastVisitAt)}</span>}
                </div>
                <button className="quiet-link" type="button" onClick={openPreview}>
                  Open preview without deciding
                </button>
              </div>
            </article>
          </div>

          <div className="action-dock three">
            {ACTIONS.map((action) => (
              <button
                key={action.key}
                type="button"
                className={`decision big ${action.className}`}
                disabled={lifting}
                onClick={() => takeDown(action.key)}
              >
                <strong>{action.label}</strong>
                <span>{action.hint}</span>
              </button>
            ))}
          </div>
          <button className="text-btn" type="button" onClick={() => skipToEnd(current.id)}>
            Skip — ask me later
          </button>
          <p className="khints">
            <kbd>D</kbd> delete · <kbd>S</kbd> later · <kbd>3</kbd> keep · <kbd>O</kbd> open · <kbd>U</kbd> undo ·{' '}
            <kbd>J</kbd> skip
          </p>

          {upcoming.length > 0 && (
            <p className="up-next">
              Next: {upcoming.map((it) => it.title || it.domain).join(' · ')}
            </p>
          )}
        </>
      )}
    </div>
  )
}
