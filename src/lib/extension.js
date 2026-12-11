export const APP_SOURCE = 'graveyard-app'
export const EXT_SOURCE = 'graveyard-extension'

// postMessage from a parent frame keeps the parent's origin and source.
// Same-origin child frames would pass an origin check, so source must be
// this window. Content-script and MAIN-world delivers both look like that.
export function isTrustedPageMessage(event) {
  return event.origin === window.location.origin && event.source === window
}

// The extension parks a queued mutation and refuses to run it once
// MUTATION_TTL_MS (30 minutes, extension/background.js) has passed. Wait a
// little longer than that here so the extension's own expiry always wins the
// race: a confirmed mutation can never run after this page stopped listening.
export const CONFIRM_WAIT_MS = 31 * 60 * 1000

function uuid() {
  return crypto.randomUUID()
}

export function askExtension(payload, timeoutMs = 8000, { onAwaitingConfirm } = {}) {
  return new Promise((resolve, reject) => {
    const requestId = uuid()
    const nonce = uuid()
    let awaiting = false
    let timer = setTimeout(expire, timeoutMs)

    function expire() {
      window.removeEventListener('message', onMsg)
      reject(
        new Error(
          awaiting
            ? 'That request expired before it was confirmed in the Graveyard popup. Chrome was not changed.'
            : 'Extension did not answer. Install or reload Graveyard, then refresh this tab.',
        ),
      )
    }

    function onMsg(event) {
      if (!isTrustedPageMessage(event)) return
      const data = event.data
      if (!data || data.source !== EXT_SOURCE) return
      if (data.type !== 'result' || data.requestId !== requestId) return
      if (data.awaitingConfirm) {
        // The extension queued the mutation and is waiting on the popup. Stop
        // counting down against the request and start counting against the
        // person, who now has until the extension's own TTL to confirm.
        if (awaiting) return
        awaiting = true
        clearTimeout(timer)
        timer = setTimeout(expire, CONFIRM_WAIT_MS)
        onAwaitingConfirm?.(data)
        return
      }
      clearTimeout(timer)
      window.removeEventListener('message', onMsg)
      if (data.ok === false) reject(new Error(data.error || 'Extension request failed.'))
      else resolve(data)
    }

    window.addEventListener('message', onMsg)
    window.postMessage({ source: APP_SOURCE, requestId, nonce, ...payload }, window.location.origin)
  })
}

export const PING_TIMEOUT_MS = 1200
export const COLD_START_TIMEOUT_MS = 5000
export const MARKER_WAIT_MS = 1000

// content.js stamps the document as soon as it runs. Its presence means the
// extension is installed even when the ping went unanswered, which is what a
// cold MV3 service worker looks like right after a Chrome restart.
export function extensionMarked() {
  return document.documentElement?.dataset?.graveyardExt === '1'
}

function waitForMarker(ms) {
  if (extensionMarked()) return Promise.resolve(true)
  return new Promise((resolve) => {
    const deadline = Date.now() + ms
    const timer = setInterval(() => {
      if (extensionMarked()) {
        clearInterval(timer)
        resolve(true)
      } else if (Date.now() >= deadline) {
        clearInterval(timer)
        resolve(false)
      }
    }, 100)
  })
}

async function tryPing(timeoutMs) {
  try {
    const res = await askExtension({ type: 'ping' }, timeoutMs)
    return res?.ok ? res : null
  } catch {
    return null
  }
}

// A single short ping used to decide the extension was absent, so a worker that
// was merely asleep left the app disconnected — and any mutation queued in a
// previous session went unnoticed until the next reload. Give a stamped page a
// second, longer attempt; an unstamped one still fails fast.
export async function pingExtension() {
  const quick = await tryPing(PING_TIMEOUT_MS)
  if (quick) return quick
  if (!(await waitForMarker(MARKER_WAIT_MS))) return null
  return tryPing(COLD_START_TIMEOUT_MS)
}

export async function askVisits(urls) {
  return askExtension({ type: 'visits', urls }, 30000)
}

export async function askHealth(urls, { force = false } = {}) {
  return askExtension({ type: 'health', urls, force }, 120000)
}

export async function cancelHealthScan() {
  return askExtension({ type: 'healthCancel' }, 2000)
}
