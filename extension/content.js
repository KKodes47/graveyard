const SOURCE = 'graveyard-extension'
const APP_SOURCE = 'graveyard-app'
// Derived from this script's own match patterns rather than repeated here.
// A content script cannot import lib/origins.js, and a third hand-kept copy of
// the origin list is a copy that eventually disagrees with the manifest.
const ALLOWED = (chrome.runtime.getManifest().content_scripts || [])
  .flatMap((entry) => entry.matches || [])
  .map((pattern) => pattern.replace(/\/\*$/, ''))

function allowedOrigin(origin) {
  return ALLOWED.includes(String(origin || '').replace(/\/$/, ''))
}

function deliver(pending) {
  if (!pending || !pending.type) return
  if (pending.type !== 'import' && pending.type !== 'add') return
  const data = {
    source: SOURCE,
    type: pending.type,
    items: pending.items || [],
    folders: pending.folders || [],
    tree: pending.tree || null,
  }
  try {
    sessionStorage.setItem('graveyard-pending', JSON.stringify(data))
  } catch {
    /* ignore */
  }
  window.postMessage(data, window.location.origin)
}

async function flush() {
  const { pending } = await chrome.storage.local.get('pending')
  if (!pending) return
  deliver(pending)
  await chrome.storage.local.remove('pending')
}

if (allowedOrigin(window.location.origin)) {
  document.documentElement.dataset.graveyardExt = '1'
  flush()
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.pending?.newValue) flush()
  })
}

window.addEventListener('message', (event) => {
  if (!allowedOrigin(event.origin)) return
  if (event.origin !== window.location.origin) return
  const data = event.data
  if (!data || data.source !== APP_SOURCE) return
  if (!['ping', 'apply', 'restore', 'visits', 'health', 'healthCancel'].includes(data.type)) return
  chrome.runtime.sendMessage({ ...data, source: APP_SOURCE }, (res) => {
    const err = chrome.runtime.lastError
    window.postMessage(
      {
        ...res,
        source: SOURCE,
        type: 'result',
        requestId: data.requestId,
        ok: !err && res?.ok !== false,
        error: err?.message || res?.error,
      },
      event.origin,
    )
  })
})

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'mutation-result') return undefined
  window.postMessage(
    {
      ...message,
      source: SOURCE,
      type: 'result',
    },
    window.location.origin,
  )
  sendResponse({ ok: true })
  return false
})
