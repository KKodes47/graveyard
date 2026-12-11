import { useState } from 'react'

export default function DropZone({ onFile, busy, children }) {
  const [over, setOver] = useState(false)

  function take(file) {
    if (file) onFile(file)
  }

  return (
    <div
      className={`drop ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        take(e.dataTransfer.files?.[0])
      }}
    >
      <div className="drop-stone" aria-hidden="true" />
      <strong>{busy ? 'Reading your links…' : 'Drop your bookmarks file'}</strong>
      <div className="drop-hint">
        Chrome, Firefox, or Edge: Bookmarks → Export. Or a Pocket / Raindrop CSV.
      </div>
      <div className="actions">
        <label className="btn btn-primary">
          Choose file
          <input
            data-testid="file-input"
            type="file"
            accept=".html,.htm,.csv,.json,.txt,text/html,text/csv,application/json"
            disabled={busy}
            onChange={(e) => {
              take(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {children}
      </div>
    </div>
  )
}
