import { Link } from 'react-router-dom'
import manifest from '../../extension/manifest.json'

const ISSUES = 'https://github.com/KKodes47/graveyard/issues'
const VERSION = manifest.version

export default function Support() {
  return (
    <article className="legal" data-testid="support-page">
      <p className="kicker">Support</p>
      <h1>Get Graveyard talking, then get a person</h1>
      <p className="lede">
        Most trouble is a stale extension or a tab that was open before you reloaded it. Privacy,
        history, and dead-link questions are answered on the <Link to="/privacy">privacy page</Link>
        . If that is not enough, open an issue on GitHub.
      </p>

      <h2>Contact</h2>
      <p>
        Open an issue at{' '}
        <a href={ISSUES} data-testid="support-email" target="_blank" rel="noreferrer">
          GitHub Issues
        </a>
        . Say which browser you use and which version the extension card shows.
        Never paste your bookmarks or a progress file.
      </p>
      <p>
        The current extension is version <strong data-testid="support-version">{VERSION}</strong>.
        The card at <code>chrome://extensions</code> shows the one you have installed.
      </p>

      <h2>Install and reload</h2>
      <ol>
        <li>
          Open <code>chrome://extensions</code>, turn on Developer mode, Load unpacked, and choose
          the <code>extension</code> folder from this project.
        </li>
        <li>Confirm the Graveyard card shows version {VERSION} or newer, then click Reload.</li>
        <li>Refresh the Graveyard tab. The page should show that the extension is present.</li>
      </ol>
      <p>
        The extension only talks to Graveyard running on this computer
        (<code>http://127.0.0.1:5173</code> or <code>http://localhost:5173</code>). Start the app
        with <code>npm run dev</code> before you open the popup.
      </p>

      <h2>Import, Apply, Restore</h2>
      <ul>
        <li>
          <strong>Import bookmarks and open Graveyard</strong> in the toolbar popup copies the Chrome tree into
          Graveyard. Delete in the app is only a plan.
        </li>
        <li>
          <strong>Apply</strong> queues work. Chrome does not change until you confirm in that same
          popup. A live-tree backup is verified first.
        </li>
        <li>
          <strong>Restore</strong> puts back bookmarks this sitting actually deleted, once. Restore
          full snapshot is disaster recovery from the verified tree.
        </li>
      </ul>

      <h2>Visit history and dead-link checks</h2>
      <p>
        Both are optional. Open the popup and use <strong>Allow visit history</strong> or{' '}
        <strong>Allow dead-link checks</strong>. Chrome’s permission prompt is the consent step.
        Neither sitting auto-deletes. Details, retention, and how to turn them off are on{' '}
        <Link to="/privacy">Privacy</Link>.
      </p>

      <h2>Clear local data</h2>
      <p>
        Start over or Clear this device wipes the pile on this browser. Uninstall the extension to
        drop its local store. Chrome bookmarks stay unless you already Applied.
      </p>

      <p className="privacy">
        We cannot see your bookmarks from here. If you write in, send only what you are comfortable
        sharing.
      </p>
    </article>
  )
}
