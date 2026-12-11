import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useSession } from '../store/SessionContext.jsx'
import { ageLabel } from '../lib/url.js'
import { formatNumber } from '../lib/format.js'
import { filterItems } from '../lib/search.js'
import DomainMark from '../components/DomainMark.jsx'

export default function Review() {
  const { items, decide, decideMany, bringToFront } = useSession()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  if (!items.length) return <Navigate to="/" replace />

  const domain = params.get('domain') || ''
  const older = Number(params.get('older') || 0)
  const health = params.get('health') || ''
  const neverOpened = params.get('never') === '1'
  const q = params.get('q') || ''

  const list = filterItems(items, { q, health, neverOpened, domain, olderYears: older, status: 'inbox' })

  const title = domain
    ? `From ${domain}`
    : health
      ? health === 'gone'
        ? 'Gone links'
        : health === 'moved'
          ? 'Moved links'
          : `Health: ${health}`
      : neverOpened
        ? 'Never opened'
        : older
          ? `Older than ${older} year${older === 1 ? '' : 's'}`
          : q
            ? 'Search'
            : 'Review'

  async function bulk(status) {
    await decideMany(
      list.map((it) => it.id),
      status,
    )
  }

  return (
    <div>
      <h1 style={{ fontSize: 40, marginTop: 0 }}>{title}</h1>
      <p className="lede">
        {formatNumber(list.length)} still in the pile
        {domain ? ` from ${domain}` : ''}
        {older ? `, older than ${older} years` : ''}.
      </p>
      <div className="row-btns" style={{ marginTop: 0, marginBottom: 20 }}>
        <input
          className="search"
          data-testid="search"
          placeholder="Search title, URL, domain, folder"
          value={q}
          onChange={(e) => {
            const next = new URLSearchParams(params)
            if (e.target.value) next.set('q', e.target.value)
            else next.delete('q')
            setParams(next, { replace: true })
          }}
        />
      </div>
      {list.length > 0 && (
        <div className="row-btns" style={{ marginTop: 0, marginBottom: 20 }}>
          <button
            className="btn btn-primary"
            type="button"
            onClick={async () => {
              await bringToFront(list.map((it) => it.id))
              navigate('/clean')
            }}
          >
            Decide these next
          </button>
          <button className="ghost" type="button" onClick={() => bulk('deleted')}>
            Delete all shown
          </button>
          <button className="ghost" type="button" onClick={() => bulk('soon')}>
            Later all shown
          </button>
          <button className="ghost" type="button" onClick={() => bulk('keep')}>
            Keep all shown
          </button>
        </div>
      )}
      {list.length === 0 ? (
        <p className="empty">
          Nothing matches. <Link to="/report">Back to the pile</Link>
        </p>
      ) : (
        <div className="list">
          {list.map((item) => (
            <div className="list-row" key={item.id}>
              <DomainMark domain={item.domain} />
              <div>
                <a href={item.url} target="_blank" rel="noreferrer">
                  {item.title}
                </a>
                <small>
                  {item.domain} · {ageLabel(item.addedAt)}
                  {item.folder ? ` · ${item.folder}` : ''}
                  {item.health ? ` · ${item.health}` : ''}
                  {item.neverOpened ? ' · never opened' : ''}
                </small>
              </div>
              <button className="ghost" type="button" onClick={() => decide(item.id, 'deleted')}>
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
