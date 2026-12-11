export function formatNumber(n) {
  return new Intl.NumberFormat('en-US').format(n)
}

export function formatYear(iso) {
  if (!iso) return '—'
  const y = new Date(iso).getFullYear()
  return Number.isFinite(y) ? String(y) : '—'
}

export function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDuration(ms) {
  if (!ms || ms < 0) return '0m'
  const minutes = Math.round(ms / 60000)
  if (minutes < 1) return '<1m'
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h}h ${m}m` : `${h}h`
}
