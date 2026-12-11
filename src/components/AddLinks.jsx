import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { parseUrlList } from '../lib/parse.js'
import { useSession } from '../store/SessionContext.jsx'

export function bookmarkletHref(origin = window.location.origin) {
  const app = JSON.stringify(`${origin.replace(/\/$/, '')}/`)
  return `javascript:void((function(){var a=${app};var u=encodeURIComponent(location.href);var t=encodeURIComponent(document.title||'');open(a+'?add='+u+'&title='+t,'graveyard');})())`
}

export default function AddLinks({ busy, setBusy }) {
  const { addItems, setError, setNotice, items } = useSession()
  const [text, setText] = useState('')
  const navigate = useNavigate()
  const savelet = useMemo(() => bookmarkletHref(), [])

  async function addPasted(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await addItems(parseUrlList(text))
      setText('')
      if (result?.skipped) {
        setNotice(`Added ${result.count} · skipped ${result.skipped} duplicates.`)
      }
      navigate(items.length || result.count ? (items.length ? '/clean' : '/report') : '/')
    } catch (err) {
      setError(err.message || 'Could not add those links.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="add-card">
      <div className="actions" style={{ justifyContent: 'flex-start', marginBottom: 16 }}>
        <a className="btn" href={savelet} data-testid="bookmarklet" onClick={(e) => e.preventDefault()}>
          + Graveyard
        </a>
        <span className="hint-inline">Drag to the bookmarks bar. Click it on any page to save that tab.</span>
      </div>

      <form onSubmit={addPasted}>
        <label htmlFor="paste-urls">Or paste URLs, one per line</label>
        <textarea
          id="paste-urls"
          data-testid="paste-urls"
          rows={4}
          placeholder={'https://example.com/one\nhttps://example.com/two'}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <button className="btn btn-primary" type="submit" disabled={busy || !text.trim()}>
            Add to pile
          </button>
        </div>
      </form>
    </section>
  )
}
