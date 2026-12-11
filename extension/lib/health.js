export const HEALTH = {
  ALIVE: 'alive',
  GONE: 'gone',
  MOVED: 'moved',
  BLOCKED: 'blocked',
  UNCERTAIN: 'uncertain',
}

const CHALLENGE = /just a moment|attention required|cf-browser-verification|checking your browser|enable javascript and cookies/i

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}

export function classifyHealth({ status, ok, redirected, url, finalUrl, error, bodyStart = '' } = {}) {
  if (error === 'timeout') return { health: HEALTH.UNCERTAIN, reason: 'timeout' }
  if (error === 'network' || error) return { health: HEALTH.UNCERTAIN, reason: error || 'network' }
  const code = Number(status) || 0
  if (code === 404 || code === 410) return { health: HEALTH.GONE, reason: String(code), status: code }
  if (code === 401 || code === 403) return { health: HEALTH.BLOCKED, reason: String(code), status: code }
  if (code === 429) return { health: HEALTH.BLOCKED, reason: '429', status: code }
  if (code >= 500) return { health: HEALTH.UNCERTAIN, reason: String(code), status: code }
  if (CHALLENGE.test(bodyStart)) return { health: HEALTH.BLOCKED, reason: 'challenge', status: code }
  if (redirected) {
    const from = hostOf(url)
    const to = hostOf(finalUrl || url)
    if (from && to && from !== to) {
      return { health: HEALTH.MOVED, reason: 'redirect', status: code, finalUrl: finalUrl || url }
    }
  }
  if (ok || (code >= 200 && code < 400)) return { health: HEALTH.ALIVE, reason: 'ok', status: code, finalUrl }
  return { health: HEALTH.UNCERTAIN, reason: code ? String(code) : 'unknown', status: code }
}

export function healthLabel(health) {
  if (health === HEALTH.GONE) return 'gone'
  if (health === HEALTH.MOVED) return 'moved'
  if (health === HEALTH.BLOCKED) return 'blocked'
  if (health === HEALTH.UNCERTAIN) return 'uncertain'
  if (health === HEALTH.ALIVE) return 'alive'
  return ''
}
