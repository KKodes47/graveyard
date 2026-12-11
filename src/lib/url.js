function isTrackingParam(name) {
  const key = String(name || '').toLowerCase()
  return key.startsWith('utm_') || key.startsWith('mc_') || key === 'fbclid' || key === 'gclid' || key === 'ref_src'
}

export function decodeEntities(value) {
  if (!value) return ''
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
}

export function extractDomain(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, '')
    return host || ''
  } catch {
    return ''
  }
}

export function normalizeUrl(rawUrl) {
  if (!rawUrl) return ''
  const trimmed = rawUrl.trim()
  try {
    const u = new URL(trimmed)
    u.hash = ''
    u.hostname = u.hostname.replace(/^www\./, '').toLowerCase()
    if (u.pathname !== '/' && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.slice(0, -1)
    }
    const kept = [...u.searchParams.entries()].filter(([k]) => !isTrackingParam(k))
    u.search = ''
    for (const [k, v] of kept) u.searchParams.append(k, v)
    return u.toString()
  } catch {
    return trimmed
  }
}

export function parseUnixOrIso(value) {
  if (value == null || value === '') return null
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const str = String(value).trim()
  if (/^\d+$/.test(str)) {
    const n = Number(str)
    const ms = n > 1e12 ? n : n * 1000
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const d = new Date(str)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function ageLabel(iso, now = Date.now()) {
  if (!iso) return 'unknown age'
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return 'unknown age'
  const days = Math.max(0, Math.floor((now - then) / 86400000))
  if (days < 1) return 'today'
  if (days < 14) return `${days}d`
  if (days < 60) return `${Math.floor(days / 7)}w`
  if (days < 730) return `${Math.floor(days / 30)}mo`
  return `${Math.floor(days / 365)}y`
}

export function domainHue(domain) {
  let h = 0
  for (let i = 0; i < domain.length; i += 1) h = (h * 31 + domain.charCodeAt(i)) >>> 0
  return h % 360
}
