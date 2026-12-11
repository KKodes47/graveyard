export const BODY_LIMIT = 1500
export const SCAN_CONCURRENCY = 4
export const HEALTH_CACHE_TTL_MS = 24 * 60 * 60 * 1000

export async function readPrefix(response, max = BODY_LIMIT) {
  if (!response) return ''
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text()
    return String(text || '').slice(0, max)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let out = ''
  try {
    while (out.length < max) {
      const { done, value } = await reader.read()
      if (done) break
      out += decoder.decode(value, { stream: true })
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      /* already closed */
    }
  }
  return out.slice(0, max)
}

export function cacheFresh(entry, now = Date.now(), ttl = HEALTH_CACHE_TTL_MS) {
  if (!entry?.checkedAt) return false
  const at = new Date(entry.checkedAt).getTime()
  if (!Number.isFinite(at)) return false
  return now - at < ttl
}

export async function mapPool(items, limit, fn, shouldStop) {
  const list = items || []
  const out = new Array(list.length)
  let next = 0
  async function worker() {
    while (true) {
      if (shouldStop && (await shouldStop())) break
      const i = next
      next += 1
      if (i >= list.length) break
      out[i] = await fn(list[i], i)
    }
  }
  const n = Math.max(1, Math.min(limit || 1, list.length || 1))
  if (!list.length) return []
  await Promise.all(Array.from({ length: n }, () => worker()))
  return out
}
