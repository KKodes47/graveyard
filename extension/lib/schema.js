import { APP_SOURCE } from './origins.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const CHROME_ID = /^[0-9]+$/

const FIELDS = {
  ping: ['source', 'type', 'requestId', 'nonce'],
  apply: ['source', 'type', 'requestId', 'nonce', 'transactionId', 'deletions', 'emptyFolders', 'retryFailed'],
  restore: ['source', 'type', 'requestId', 'nonce', 'transactionId', 'mode'],
  visits: ['source', 'type', 'requestId', 'nonce', 'urls'],
  health: ['source', 'type', 'requestId', 'nonce', 'urls', 'force'],
  healthCancel: ['source', 'type', 'requestId', 'nonce'],
}

const HTTP_URL = /^https?:\/\//i
const VISIT_LIMIT = 80
const HEALTH_LIMIT = 12
// Every other list in this schema is bounded; this one was not. Set well above
// any real library so a genuine mass cleanup still goes through in one batch.
export const MUTATION_LIMIT = 50000

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function validateChromeId(id) {
  return typeof id === 'string' && CHROME_ID.test(id)
}

function validateUrlList(list, limit) {
  if (!Array.isArray(list)) return { ok: false, error: 'urls must be an array' }
  if (list.length === 0) return { ok: false, error: 'urls required' }
  if (list.length > limit) return { ok: false, error: `At most ${limit} urls per request` }
  const value = []
  for (const url of list) {
    if (typeof url !== 'string' || url.length > 2048 || !HTTP_URL.test(url)) {
      return { ok: false, error: 'Invalid url' }
    }
    value.push(url)
  }
  return { ok: true, value }
}

function validateIdList(list, label) {
  if (list == null) return { ok: true, value: [] }
  if (!Array.isArray(list)) return { ok: false, error: `${label} must be an array` }
  if (list.length > MUTATION_LIMIT) {
    return { ok: false, error: `At most ${MUTATION_LIMIT} ${label} per request` }
  }
  const value = []
  for (const row of list) {
    if (!isPlainObject(row)) return { ok: false, error: `${label} entries must be objects` }
    const keys = Object.keys(row)
    if (keys.some((k) => k !== 'chromeId')) return { ok: false, error: `${label} only accepts chromeId` }
    if (!validateChromeId(row.chromeId)) return { ok: false, error: `Invalid chromeId in ${label}` }
    value.push({ chromeId: row.chromeId })
  }
  return { ok: true, value }
}

export function validateMessage(data) {
  if (!isPlainObject(data)) return { ok: false, error: 'Invalid message' }
  if (data.source !== APP_SOURCE) return { ok: false, error: 'Invalid source' }
  const allowed = FIELDS[data.type]
  if (!allowed) return { ok: false, error: 'Unknown operation' }
  for (const key of Object.keys(data)) {
    if (!allowed.includes(key)) return { ok: false, error: `Unexpected field: ${key}` }
  }
  if (!UUID.test(data.requestId || '')) return { ok: false, error: 'Invalid requestId' }
  if (typeof data.nonce !== 'string' || data.nonce.length < 8 || data.nonce.length > 128) {
    return { ok: false, error: 'Invalid nonce' }
  }

  if (data.type === 'ping') return { ok: true, value: { ...data } }

  if (data.type === 'healthCancel') return { ok: true, value: { ...data } }

  if (data.type === 'visits' || data.type === 'health') {
    const limit = data.type === 'visits' ? VISIT_LIMIT : HEALTH_LIMIT
    const urls = validateUrlList(data.urls, limit)
    if (!urls.ok) return urls
    if (data.force != null && typeof data.force !== 'boolean') {
      return { ok: false, error: 'force must be boolean' }
    }
    return { ok: true, value: { ...data, urls: urls.value, force: data.force === true } }
  }

  if (data.type === 'apply') {
    if (data.transactionId != null && !UUID.test(data.transactionId)) {
      return { ok: false, error: 'Invalid transactionId' }
    }
    const deletions = validateIdList(data.deletions, 'deletions')
    if (!deletions.ok) return deletions
    const emptyFolders = validateIdList(data.emptyFolders, 'emptyFolders')
    if (!emptyFolders.ok) return emptyFolders
    if (data.retryFailed != null && typeof data.retryFailed !== 'boolean') {
      return { ok: false, error: 'retryFailed must be boolean' }
    }
    return {
      ok: true,
      value: {
        ...data,
        deletions: deletions.value,
        emptyFolders: emptyFolders.value,
        retryFailed: data.retryFailed === true,
      },
    }
  }

  if (data.transactionId != null && !UUID.test(data.transactionId)) {
    return { ok: false, error: 'Invalid transactionId' }
  }
  const mode = data.mode || 'operations'
  if (mode !== 'operations' && mode !== 'snapshot') {
    return { ok: false, error: 'Invalid restore mode' }
  }
  return { ok: true, value: { ...data, mode } }
}

export function nonceSeen(store, nonce, now = Date.now(), ttlMs = 60 * 60 * 1000) {
  const next = {}
  for (const [key, at] of Object.entries(store || {})) {
    if (now - at < ttlMs) next[key] = at
  }
  if (next[nonce]) return { ok: false, error: 'Replay detected', store: next }
  next[nonce] = now
  const keys = Object.keys(next)
  if (keys.length > 400) {
    const oldest = keys.sort((a, b) => next[a] - next[b]).slice(0, keys.length - 400)
    for (const key of oldest) delete next[key]
  }
  return { ok: true, store: next }
}
