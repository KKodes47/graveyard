import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useSession } from '../store/SessionContext.jsx'
import { duplicateGroups, extrasForAll } from '../lib/duplicates.js'
import { ageLabel } from '../lib/url.js'
import { formatNumber } from '../lib/format.js'

export default function Duplicates() {
  const { items, decideMany, bringToFront } = useSession()
  const navigate = useNavigate()
  if (!items.length) return <Navigate to="/" replace />

  const groups = duplicateGroups(items)
  const oldest = extrasForAll(groups, 'oldest')
  const bar = extrasForAll(groups, 'bar')
  const folder = extrasForAll(groups, 'folder-each')

  async function drop(strategy) {
    const { extras } = extrasForAll(groups, strategy)
    await decideMany(
      extras.map((it) => it.id),
      'deleted',
    )
  }

  if (!groups.length) {
    return (
      <div>
        <h1 style={{ fontSize: 40, marginTop: 0 }}>Duplicates</h1>
        <p className="empty">
          No duplicate URLs in this pile. <Link to="/report">Back to the pile</Link>
        </p>
      </div>
    )
  }

  const conflictCount = oldest.conflicts.length

  return (
    <div>
      <h1 style={{ fontSize: 40, marginTop: 0 }}>Duplicates</h1>
      <p className="lede">
        {formatNumber(groups.length)} URLs appear more than once. Bulk actions only change Inbox copies.
        Keep and Open stay. Chrome is not changed until you Apply.
      </p>
      {conflictCount > 0 && (
        <p className="privacy" data-testid="dupe-conflict">
          {formatNumber(conflictCount)} group{conflictCount === 1 ? '' : 's'} have more than one explicit Keep or
          Open. Those copies were left untouched.
        </p>
      )}
      <div className="row-btns" style={{ marginTop: 0, marginBottom: 20 }}>
        <button className="btn btn-primary" type="button" onClick={() => drop('oldest')}>
          Keep oldest copy ({formatNumber(oldest.extras.length)} extras)
        </button>
        <button className="ghost" type="button" onClick={() => drop('bar')}>
          Keep bookmark-bar copy ({formatNumber(bar.extras.length)})
        </button>
        <button className="ghost" type="button" onClick={() => drop('folder-each')}>
          Keep one in every folder ({formatNumber(folder.extras.length)})
        </button>
      </div>
      <div className="list">
        {groups.map((group) => (
          <div className="card" key={group.key} style={{ marginBottom: 12 }} data-testid="dupe-group">
            <h2 style={{ fontSize: 18 }}>
              {group.items[0].title} · {formatNumber(group.items.length)} copies
            </h2>
            {group.items.map((item) => (
              <div className="list-row" key={item.id} style={{ marginTop: 8 }}>
                <div>
                  <a href={item.url} target="_blank" rel="noreferrer">
                    {item.folder || 'No folder'}
                  </a>
                  <small>
                    {item.domain} · {ageLabel(item.addedAt)} · {item.status}
                  </small>
                </div>
              </div>
            ))}
            <button
              className="ghost"
              type="button"
              style={{ marginTop: 10 }}
              onClick={async () => {
                await bringToFront(group.items.filter((it) => it.status === 'inbox').map((it) => it.id))
                navigate('/clean')
              }}
            >
              Decide these next
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
