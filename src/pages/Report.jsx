import { Link, Navigate } from 'react-router-dom'
import Steps from '../components/Steps.jsx'
import { useSession } from '../store/SessionContext.jsx'
import { formatNumber, formatYear } from '../lib/format.js'

export default function Report() {
  const { report, counts, items, chromeConnected, sittingLength } = useSession()
  if (!items.length) return <Navigate to="/" replace />

  const max = report.topDomains[0]?.count || 1

  return (
    <div>
      <Steps current={2} />
      <p className="kicker">Stones still standing</p>
      <div className="stat-hero">
        <h1 className="display" data-testid="total">
          {formatNumber(report.total)}
        </h1>
        <p>
          links you saved
          {report.oldest ? `, starting in ${formatYear(report.oldest)}` : ''}.
          {report.olderThan3yPct
            ? ` ${report.olderThan3yPct}% are more than 3 years old.`
            : ''}{' '}
          Next you take them down, one at a time.
        </p>
      </div>
      <p className="privacy" style={{ marginTop: 0, marginBottom: 18 }}>
        {chromeConnected
          ? 'Imported from Chrome. Nothing in the browser changes until you review and Apply.'
          : 'This is a copy. Export a cleaner library when you are done — or import from the Chrome extension to apply later.'}
      </p>

      <div className="row-btns" style={{ marginTop: 0, marginBottom: 22 }}>
        <Link className="btn btn-primary" to="/clean">
          Clear {sittingLength} bookmarks
        </Link>
        {report.duplicates > 0 && (
          <Link className="ghost" to="/duplicates">
            Review {formatNumber(report.duplicates)} duplicates
          </Link>
        )}
        <Link className="ghost" to="/digest">
          Bookmark health
        </Link>
        <Link className="ghost" to="/review">
          Search
        </Link>
        <Link className="ghost" to="/done">
          Skip to export
        </Link>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Mostly from</h2>
          <div className="bars">
            {report.topDomains.map((row) => (
              <div className="bar-row" key={row.domain}>
                <span>{row.domain}</span>
                <b>{formatNumber(row.count)}</b>
                <div className="track">
                  <i style={{ width: `${Math.max(6, (row.count / max) * 100)}%` }} />
                </div>
                <Link className="quiet-link" to={`/review?domain=${encodeURIComponent(row.domain)}`}>
                  Review all from {row.domain}
                </Link>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Quick facts</h2>
          <div className="facts">
            <div>
              <span>Older than a year</span>
              <b>
                {formatNumber(report.olderThan1y)} ({report.olderThan1yPct}%)
              </b>
            </div>
            <div>
              <span>Older than 3 years</span>
              <b>
                {formatNumber(report.olderThan3y)} ({report.olderThan3yPct}%)
              </b>
            </div>
            <div>
              <span>Older than 5 years</span>
              <b>
                {formatNumber(report.olderThan5y || 0)} ({report.olderThan5yPct || 0}%)
              </b>
            </div>
            <div>
              <span>Duplicates</span>
              <b>{formatNumber(report.duplicates)}</b>
            </div>
            <div>
              <span>Already decided</span>
              <b>{formatNumber(counts.resolved)}</b>
            </div>
          </div>
          <div className="row-btns" style={{ marginTop: 16 }}>
            <Link className="ghost" to="/review?older=1">
              Review older than a year
            </Link>
            <Link className="ghost" to="/review?older=3">
              Review older than 3 years
            </Link>
            <Link className="ghost" to="/review?older=5">
              Review older than 5 years
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
