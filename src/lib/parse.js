import { parseCsv, headerIndex, pick } from './csv.js'
import { decodeEntities, extractDomain, normalizeUrl, parseUnixOrIso } from './url.js'

const SKIP_HREFS = /^(javascript:|data:|place:|chrome:|about:|file:)/i

export function itemIdForUrl(url, occurrence = 0) {
  const key = normalizeUrl(url)
  let h1 = 2166136261
  let h2 = 2166136261 ^ 0x9e3779b9
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 16777619)
    h2 = Math.imul(h2 ^ c, 2246822519)
    h2 ^= h2 >>> 13
  }
  const a = (h1 >>> 0).toString(16).padStart(8, '0')
  const b = (h2 >>> 0).toString(16).padStart(8, '0')
  const base = `url-${a}${b}`
  return occurrence ? `${base}:${occurrence}` : base
}

function makeItem(partial, i) {
  const url = (partial.url || '').trim()
  if (!url || SKIP_HREFS.test(url)) return null
  const title = decodeEntities((partial.title || '').trim()) || extractDomain(url) || url
  const chromeId = partial.chromeId != null ? String(partial.chromeId) : null
  return {
    id: chromeId ? `chrome-${chromeId}` : itemIdForUrl(url),
    url,
    title,
    domain: extractDomain(url),
    addedAt: partial.addedAt || null,
    lastVisitAt: partial.lastVisitAt || null,
    // null means "not looked up yet". Never coerce it to false: that would
    // hide the item from the visit-history lookup, which selects on null.
    neverOpened: partial.lastVisitAt ? false : (partial.neverOpened ?? null),
    folder: partial.folder || null,
    tags: partial.tags || [],
    status: partial.status || 'inbox',
    order: i,
    chromeId,
    chromeParentId: partial.chromeParentId != null ? String(partial.chromeParentId) : null,
    chromeIndex: Number.isFinite(partial.chromeIndex) ? partial.chromeIndex : null,
  }
}

function walkNetscape(node, folder, items) {
  if (!node || !node.childNodes) return
  let currentFolder = folder
  for (const child of node.childNodes) {
    const tag = child.nodeName
    if (tag === 'DT') {
      const heading = child.querySelector?.(':scope > h3') || [...(child.children || [])].find((el) => el.tagName === 'H3')
      const anchor = child.querySelector?.(':scope > a') || [...(child.children || [])].find((el) => el.tagName === 'A')
      if (heading) {
        currentFolder = [folder, heading.textContent.trim()].filter(Boolean).join('/')
      }
      if (anchor) {
        const href = anchor.getAttribute('href') || ''
        if (href && !SKIP_HREFS.test(href)) {
          items.push({
            url: href,
            title: anchor.textContent || '',
            addedAt: parseUnixOrIso(anchor.getAttribute('add_date') || anchor.getAttribute('ADD_DATE')),
            folder: currentFolder,
            tags: (anchor.getAttribute('tags') || '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
          })
        }
      }
      const nested = child.querySelector?.(':scope > dl') || [...(child.children || [])].find((el) => el.tagName === 'DL')
      if (nested) walkNetscape(nested, currentFolder, items)
    } else if (tag === 'DL') {
      walkNetscape(child, currentFolder, items)
    } else {
      walkNetscape(child, currentFolder, items)
    }
  }
}

export function parseNetscapeHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const items = []
  const root = doc.querySelector('dl') || doc.body
  walkNetscape(root, '', items)
  if (items.length === 0) {
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || ''
      if (!href || SKIP_HREFS.test(href)) continue
      items.push({
        url: href,
        title: a.textContent || '',
        addedAt: parseUnixOrIso(a.getAttribute('add_date') || a.getAttribute('ADD_DATE')),
        folder: null,
        tags: [],
      })
    }
  }
  return items
}

function looksLikeUrl(value) {
  return /^https?:\/\//i.test(value || '')
}

export function parseBookmarkCsv(text) {
  const rows = parseCsv(text)
  if (rows.length < 2) return []
  const first = rows[0].map((c) => c.trim().toLowerCase())
  const hasHeader = first.some((c) => ['url', 'href', 'link', 'title', 'name'].includes(c))
  const header = hasHeader ? headerIndex(rows[0]) : null
  const data = hasHeader ? rows.slice(1) : rows
  const items = []

  for (const row of data) {
    let url = ''
    let title = ''
    let addedAt = null
    let folder = null
    let tags = []

    if (header) {
      url = pick(row, header, ['url', 'href', 'link', 'item_url'])
      title = pick(row, header, ['title', 'name', 'item_title'])
      addedAt = parseUnixOrIso(
        pick(row, header, ['time_added', 'created', 'created_at', 'add_date', 'date_added', 'time']),
      )
      folder = pick(row, header, ['folder', 'collection', 'list', 'tags_folder']) || null
      const tagRaw = pick(row, header, ['tags', 'labels'])
      tags = tagRaw
        ? tagRaw.split(/[|,]/).map((t) => t.trim()).filter(Boolean)
        : []
    } else {
      url = row.find(looksLikeUrl) || ''
      title = row.find((c) => c && !looksLikeUrl(c)) || ''
    }

    if (url) items.push({ url, title, addedAt, folder, tags })
  }
  return items
}

export function parseUrlList(text) {
  const items = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const md = line.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)/)
    if (md) {
      items.push({ url: md[2], title: md[1], addedAt: null, folder: null, tags: [] })
      continue
    }
    const pipe = line.match(/^(.*)\s[|—-]\s(https?:\/\/\S+)/)
    if (pipe && looksLikeUrl(pipe[2])) {
      items.push({ url: pipe[2], title: pipe[1].trim(), addedAt: null, folder: null, tags: [] })
      continue
    }
    const token = line.split(/\s+/)[0]
    if (looksLikeUrl(token)) {
      items.push({ url: token, title: line.slice(token.length).trim(), addedAt: null, folder: null, tags: [] })
    }
  }
  return items
}

export function detectFormat(name, text) {
  const lower = (name || '').toLowerCase()
  const head = text.slice(0, 2000)
  if (lower.endsWith('.csv') || /^[\w"]+,[\w"]+/.test(head) && !/<a\s/i.test(head)) return 'csv'
  if (/NETSCAPE-Bookmark-file/i.test(head) || /<DL/i.test(head) || /<A\s+HREF=/i.test(head)) return 'netscape-html'
  if (/https?:\/\//.test(head)) return 'url-list'
  return 'unknown'
}

export function itemsFromRaw(raw, startOrder = 0) {
  const items = []
  const warnings = []
  const seen = new Map()
  raw.forEach((row, i) => {
    const item = makeItem({ ...row }, startOrder + i)
    if (!item) {
      warnings.push(`Skipped row ${i + 1}`)
      return
    }
    item.order = startOrder + i
    if (!item.chromeId) {
      const key = normalizeUrl(item.url)
      const n = seen.get(key) || 0
      seen.set(key, n + 1)
      item.id = itemIdForUrl(item.url, n)
    }
    items.push(item)
  })
  return { items, warnings }
}

export function parseBookmarkFile(name, text) {
  const format = detectFormat(name, text)
  let raw = []

  if (format === 'csv') raw = parseBookmarkCsv(text)
  else if (format === 'netscape-html') raw = parseNetscapeHtml(text)
  else if (format === 'url-list') raw = parseUrlList(text)
  else {
    raw = parseNetscapeHtml(text)
    if (raw.length === 0) raw = parseBookmarkCsv(text)
    if (raw.length === 0) raw = parseUrlList(text)
  }

  const { items, warnings } = itemsFromRaw(raw)
  if (items.length === 0) {
    throw new Error(
      'No links found. Paste URLs, use the bookmarklet / extension, or drop a bookmarks HTML / CSV.',
    )
  }

  return { format: format === 'unknown' ? 'detected' : format, items, warnings }
}
