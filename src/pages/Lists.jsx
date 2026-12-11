import { useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useSession } from '../store/SessionContext.jsx'
import { downloadText, toCsv, toNetscapeHtml } from '../lib/export.js'
import { ageLabel } from '../lib/url.js'

export default function Lists({ kind }) {
  const { keep, soon, opened, items, decide, decideMany } = useSession()
  const [query, setQuery] = useState('')
  const title = kind === 'soon' ? 'Later' : 'Kept'
  const empty =
    kind === 'soon'
      ? 'Nothing parked for later yet.'
      : 'Nothing kept yet. Delete or keep as you go — keepers land here.'

  const list = useMemo(() => {
    const source = kind === 'soon' ? soon : [...keep, ...opened]
    const q = query.trim().toLowerCase()
    if (!q) return source
    return source.filter((item) =>
      [item.title, item.url, item.domain, item.folder].some((v) => String(v || '').toLowerCase().includes(q)),
    )
  }, [kind, keep, soon, opened, query])
  const full = kind === 'soon' ? soon : [...keep, ...opened]

  if (!items.length) return <Navigate to="/" replace />

  function exportList(format) {
    if (format === 'html') downloadText('graveyard-kept.html', toNetscapeHtml(list), 'text/html')
    else downloadText('graveyard-kept.csv', toCsv(list), 'text/csv')
  }

  return (
    <div>
      <h1 style={{ fontSize: 40, marginTop: 0 }}>{title}</h1>
      <p className="lede" style={{ marginBottom: 20 }}>
        {full.length} links. Put one back in the pile if you change your mind.
      </p>
      {full.length > 0 && (
        <div className="row-btns" style={{ marginTop: 0, marginBottom: 20 }}>
          <input
            className="search"
            data-testid="list-search"
            placeholder="Search title, URL, domain, folder"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="ghost" type="button" onClick={() => exportList('html')}>
            Export HTML
          </button>
          <button className="ghost" type="button" onClick={() => exportList('csv')}>
            Export CSV
          </button>
          {kind === 'soon' && list.length > 0 && (
            <button className="ghost" type="button" onClick={() => decideMany(list.map((it) => it.id), 'inbox')}>
              Put filtered back
            </button>
          )}
        </div>
      )}
      {list.length === 0 ? (
        <p className="empty">
          {full.length ? 'No matches.' : empty} <Link to="/clean">Back to deciding</Link>
        </p>
      ) : (
        <div className="list">
          {list.map((item) => (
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
              <button className="ghost" type="button" onClick={() => decide(item.id, 'inbox')}>
                Put back
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
