import { Link, useParams } from 'react-router-dom'
import { parseCertificatePath } from '../lib/certificate.js'
import { formatNumber } from '../lib/format.js'

export default function Laid() {
  const { buried, span } = useParams()
  const parsed = parseCertificatePath(buried, span)
  const years = parsed.from && parsed.to ? `${parsed.from}–${parsed.to}` : parsed.from || ''

  return (
    <div>
      <section className="certificate" data-testid="laid-card">
        <div className="label">GRAVEYARD</div>
        <h1>Here lie {formatNumber(parsed.buried)} links</h1>
        <div className="span">{years}</div>
        <p className="fine">A sitting on this computer. The pile never left the browser.</p>
      </section>
      <p className="lede">
        Graveyard is a private bookmark cleaner. Deletes wait for a verified backup and a confirm in the extension
        popup.
      </p>
      <div className="row-btns">
        <Link className="btn btn-primary" to="/">
          Clean your own pile
        </Link>
      </div>
    </div>
  )
}
