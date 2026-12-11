import { useState } from 'react'
import { domainHue } from '../lib/url.js'

export default function DomainMark({ domain }) {
  const [failed, setFailed] = useState(false)
  const hue = domainHue(domain || '?')
  const host = (domain || '').replace(/^www\./, '')
  const letter = host.charAt(0).toUpperCase() || '?'
  const src = host && !failed ? `https://${host}/favicon.ico` : ''
  return (
    <div
      className="mark"
      style={{ background: `linear-gradient(180deg, hsl(${hue} 22% 72%), hsl(${hue} 28% 52%))` }}
      aria-hidden="true"
    >
      {src ? (
        <img src={src} alt="" width="28" height="28" onError={() => setFailed(true)} />
      ) : (
        letter
      )}
    </div>
  )
}
