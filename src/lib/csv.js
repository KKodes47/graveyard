export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let inQuotes = false

  const source = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]
    const next = source[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch !== '\r') {
      cell += ch
    }
  }
  if (cell.length || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export function headerIndex(header) {
  const map = {}
  header.forEach((name, i) => {
    map[String(name).trim().toLowerCase().replace(/[\s-]+/g, '_')] = i
  })
  return map
}

export function pick(row, index, names) {
  for (const name of names) {
    if (index[name] != null && row[index[name]] != null && String(row[index[name]]).trim()) {
      return String(row[index[name]]).trim()
    }
  }
  return ''
}
