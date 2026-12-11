function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function csvEscape(value) {
  const s = String(value ?? '')
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function bookmarkAnchor(it, addDate) {
  const ts = it.addedAt ? Math.floor(new Date(it.addedAt).getTime() / 1000) : addDate
  const tags = (it.tags || []).filter(Boolean).join(',')
  const tagAttr = tags ? ` TAGS="${escapeHtml(tags)}"` : ''
  return `<A HREF="${escapeHtml(it.url)}" ADD_DATE="${ts}"${tagAttr}>${escapeHtml(it.title)}</A>`
}

function insertFolder(root, parts) {
  let node = root
  for (const part of parts) {
    if (!part) continue
    if (!node.children.has(part)) node.children.set(part, { name: part, children: new Map(), items: [] })
    node = node.children.get(part)
  }
  return node
}

function writeFolder(node, lines, indent, addDate) {
  const pad = '    '.repeat(indent)
  for (const child of node.children.values()) {
    lines.push(`${pad}<DT><H3 ADD_DATE="${addDate}">${escapeHtml(child.name)}</H3>`)
    lines.push(`${pad}<DL><p>`)
    writeFolder(child, lines, indent + 1, addDate)
    lines.push(`${pad}</DL><p>`)
  }
  for (const it of node.items) {
    lines.push(`${pad}<DT>${bookmarkAnchor(it, addDate)}`)
  }
}

export function toNetscapeHtml(items) {
  const root = { name: '', children: new Map(), items: [] }
  for (const it of items) {
    const parts = String(it.folder || 'Kept')
      .split('/')
      .map((p) => p.trim())
      .filter(Boolean)
    insertFolder(root, parts).items.push(it)
  }

  const addDate = Math.floor(Date.now() / 1000)
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ]
  writeFolder(root, lines, 1, addDate)
  lines.push('</DL><p>')
  return lines.join('\n')
}

export function toCsv(items) {
  const header = ['title', 'url', 'domain', 'addedAt', 'folder', 'status', 'tags']
  const rows = items.map((it) =>
    [it.title, it.url, it.domain, it.addedAt || '', it.folder || '', it.status, (it.tags || []).join('|')]
      .map(csvEscape)
      .join(','),
  )
  return [header.join(','), ...rows].join('\n')
}

export function toSessionJson(items, meta = {}) {
  return JSON.stringify(
    {
      version: 1,
      savedAt: new Date().toISOString(),
      meta,
      items,
    },
    null,
    2,
  )
}

export function parseSessionJson(text) {
  const data = JSON.parse(text)
  if (!data || !Array.isArray(data.items)) {
    throw new Error('Not a Graveyard progress file.')
  }
  return data
}

export function downloadText(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
