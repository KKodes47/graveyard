import { Link } from 'react-router-dom'

const UPDATED = '23 August 2026'

export default function Privacy() {
  return (
    <article className="legal" data-testid="privacy-page">
      <p className="kicker">Privacy</p>
      <h1>What Graveyard handles, and what it never sees</h1>
      <p className="lede">
        Graveyard is a bookmark cleaner. There is no account. Bookmark titles, URLs, folders, visit
        counts, and scan results stay on this computer unless you choose an optional check that
        contacts a bookmarked site, or you copy a share link that contains only a count and years.
      </p>
      <p className="privacy">Last updated {UPDATED}.</p>

      <div className="limited-use" data-testid="limited-use">
        <p>
          Graveyard runs on your own computer. There is no Graveyard server, no account and no
          analytics: your bookmarks never leave this browser.
        </p>
        <p>
          Graveyard’s single purpose is safe, reversible Chrome bookmark cleanup. Chrome bookmarks,
          optional visit history for bookmarked URLs, and optional dead-link checks are used only
          for that purpose. They are not sold, not used for advertising, not used to determine
          credit-worthiness, and not transferred to third parties except as described below.
        </p>
      </div>

      <h2>Data collection</h2>
      <p>Graveyard handles only what the sitting needs:</p>
      <ul>
        <li>
          <strong>Bookmarks.</strong> Titles, URLs, folder names, positions, and Chrome IDs. Read
          when you import. Written only after you Apply and confirm in the extension popup.
        </li>
        <li>
          <strong>Your decisions.</strong> Keep, later, opened, or delete — stored in this
          browser’s IndexedDB so a refresh does not wipe the pile.
        </li>
        <li>
          <strong>Apply backups and a change log.</strong> A verified live-tree snapshot before
          deletes, plus a journal of successful deletes and restores, so Restore can put back what
          was actually removed.
        </li>
        <li>
          <strong>The current tab (optional).</strong> If you click Save this tab in the popup,
          Graveyard stores that tab’s title and URL in the local pile. <code>activeTab</code> is
          used for that click only.
        </li>
      </ul>
      <p>Graveyard does not collect names, emails, payment data, location, or an account login.</p>

      <h2>Visit history (optional)</h2>
      <p>
        The never-opened sitting can ask Chrome whether a <em>bookmarked</em> URL appears in
        history. That uses the optional <code>history</code> permission. It is requested from the
        Graveyard toolbar popup when you click <strong>Allow visit history</strong> — not at
        install, and not in the background.
      </p>
      <ul>
        <li>
          Graveyard calls <code>chrome.history.getVisits</code> for URLs already in your pile. It
          does not read your full browsing history, other sites you visited, or search terms.
        </li>
        <li>
          For each bookmarked URL it stores a visit count, last-visit time, and whether that URL
          has zero visits. That is the only use: showing never-opened bookmarks in the health check
          so you can decide. It never auto-deletes.
        </li>
        <li>
          Chrome’s own bookmark “last opened” date only records opens from the bookmarks menu. It
          cannot prove a link was never opened. History is the path that can.
        </li>
      </ul>
      <p>
        You can leave this off. The health check still works from bookmark dates you already have. To stop
        later, revoke Visit history on the extension’s site-access / permissions card in Chrome.
      </p>

      <h2>Dead-link requests (optional)</h2>
      <p>
        Scan for dead links asks for optional access to <code>http://*/*</code> and{' '}
        <code>https://*/*</code> from the popup (<strong>Allow dead-link checks</strong>), not at
        install. Chrome will show its permission prompt. Scans never delete.
      </p>
      <ul>
        <li>
          The extension fetches each bookmarked http(s) URL from this computer: HEAD first, then
          GET if the host does not allow HEAD. There is an 8 second timeout.
        </li>
        <li>
          The bookmarked site sees a request from your network, the way a tab would. Graveyard does
          not proxy the check through our servers, and we do not receive the response.
        </li>
        <li>
          Graveyard keeps the HTTP status, whether the host redirected, the final URL after a
          redirect, a short reason (gone, moved, blocked, uncertain, alive), and — only for HTML
          responses — up to 1,500 characters of the body to detect login walls and bot-check pages.
          Login walls and uncertain results are not treated as dead.
        </li>
        <li>
          Results are cached on this device for about 24 hours (at most 4,000 URLs) so a second
          scan does not hammer the same hosts.
        </li>
      </ul>

      <h2>Where it is stored</h2>
      <ul>
        <li>
          <strong>This browser.</strong> The pile, backups, hygiene results, and change log live in
          IndexedDB in the Graveyard origin (the site you opened).
        </li>
        <li>
          <strong>The extension.</strong> <code>chrome.storage.local</code> holds the current apply
          transaction, verified backup, pending confirm, a short health-scan cache, and replay
          nonces. Uninstalling the extension deletes that store.
        </li>
        <li>
          <strong>Not our servers.</strong> There is no Graveyard account and no bookmark upload.
          File drop, paste, and bookmarklet import are parsed in the page.
        </li>
      </ul>

      <h2>Retention</h2>
      <ul>
        <li>The pile stays until you clear this device, start over, or the browser profile is removed.</li>
        <li>Apply backups keep a five-item ring plus the last verified snapshot.</li>
        <li>The change log is trimmed to recent transactions (20 transactions, 4,000 entries).</li>
        <li>Undo keeps the last 80 decisions on this device.</li>
        <li>Health-scan cache entries older than a day are treated as stale; the cache is capped at 4,000 URLs.</li>
      </ul>

      <h2>Deletion</h2>
      <ul>
        <li>
          In Graveyard, <strong>Start over</strong> or <strong>Clear this device</strong> wipes the
          local pile, backups, and log. Chrome bookmarks do not change unless you already Applied.
        </li>
        <li>
          Uninstall the extension to drop its local store (transactions, health cache, pending
          confirm).
        </li>
        <li>
          Revoke optional history or site-access in Chrome to stop later lookups and fetches. Data
          already written into the pile stays until you clear it.
        </li>
        <li>
          There is nothing to delete on a Graveyard server. If you also want Chrome itself changed,
          that is Apply or Restore in the app, confirmed in the popup.
        </li>
      </ul>

      <h2>What leaves this computer</h2>
      <ul>
        <li>
          <strong>Dead-link checks</strong> — only if you allow them: an HTTP(S) request to each
          bookmarked URL, from your machine.
        </li>
        <li>
          <strong>Nothing else.</strong> Bookmarks, history hits, and scan bodies are not uploaded
          to Graveyard.
        </li>
      </ul>

      <h2>Transfers, ads, and people</h2>
      <p>
        Graveyard does not sell user data, does not use it for personalized ads, and does not give
        employees a window onto your bookmarks. Humans at Graveyard cannot read your pile because it
        is not sent to us. The only third parties that may see a request are the bookmarked sites
        you chose to scan, and the ordinary web host for a share link you copied.
      </p>
      <p>
        Transfers would happen only if required by law, needed to investigate abuse, or as part of
        a sale of the project after asking you first — and even then only data we actually hold,
        which is not your bookmark library.
      </p>

      <h2>Security</h2>
      <p>
        The production app is served over HTTPS. The extension talks only to the Graveyard app
        origins it lists, with an origin check and nonce so another site cannot replay Apply. Apply
        and Restore queue until you confirm in the popup. Local IndexedDB and{' '}
        <code>chrome.storage.local</code> are whatever protection Chrome already gives this profile;
        Graveyard does not add a separate password.
      </p>


      <p className="privacy">
        Questions: <Link to="/support">Support</Link>.
      </p>
    </article>
  )
}
