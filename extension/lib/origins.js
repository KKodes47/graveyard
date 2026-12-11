export const APP_SOURCE = 'graveyard-app'
export const EXT_SOURCE = 'graveyard-extension'

export const LOCAL_ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173']

// Graveyard runs on your own computer, so the extension trusts only the local app.
// No public host: a lapsed or hijacked domain could never talk to your bookmarks.
export const ALLOWED_ORIGINS = [...LOCAL_ORIGINS]

export function isAllowedOrigin(origin) {
  if (!origin) return false
  return ALLOWED_ORIGINS.includes(String(origin).replace(/\/$/, ''))
}

// Compare parsed origins, never string prefixes: "http://127.0.0.1:5173"
// is a prefix of "http://127.0.0.1:5173.evil.com".
export function isAppUrl(url = '') {
  try {
    return ALLOWED_ORIGINS.includes(new URL(String(url)).origin)
  } catch {
    // Not a full URL — a bare origin from sender.origin still has to match exactly.
    return isAllowedOrigin(url)
  }
}

export function appQueryUrls() {
  return ALLOWED_ORIGINS.map((origin) => `${origin}/*`)
}

export function contentScriptMatches() {
  return ALLOWED_ORIGINS.map((origin) => `${origin}/*`)
}

// The inverse: content.js reads its own manifest match patterns instead of
// keeping a third copy of the origin list. Same conversion, so the drift guard
// in manifest.test.js can check the manifest against ALLOWED_ORIGINS.
export function originsFromMatches(matches = []) {
  return matches.map((pattern) => String(pattern).replace(/\/\*$/, ''))
}
