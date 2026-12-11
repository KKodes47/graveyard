import { formatNumber, formatDuration, formatYear } from './format.js'

export function drawCertificate(canvas, { buried, kept, soon, opened, oldest, newest, elapsedMs, total }) {
  const w = 1200
  const h = 630
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')

  const night = ctx.createLinearGradient(0, 0, 0, h)
  night.addColorStop(0, '#14162c')
  night.addColorStop(0.55, '#0b0a14')
  night.addColorStop(1, '#07060f')
  ctx.fillStyle = night
  ctx.fillRect(0, 0, w, h)

  ctx.fillStyle = '#f0e4b8'
  ctx.beginPath()
  ctx.arc(1040, 130, 46, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(240, 228, 184, 0.12)'
  ctx.beginPath()
  ctx.arc(1040, 130, 110, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(255, 122, 42, 0.35)'
  ctx.lineWidth = 2
  ctx.strokeRect(36, 36, w - 72, h - 72)

  ctx.fillStyle = '#ff7a2a'
  ctx.font = '600 18px Cinzel, Fraunces, Georgia, serif'
  ctx.fillText('GRAVEYARD', 72, 100)

  ctx.fillStyle = '#efe6d4'
  ctx.font = '500 64px Fraunces, Georgia, serif'
  ctx.fillText('Here lie', 72, 190)
  ctx.font = '600 88px Fraunces, Georgia, serif'
  ctx.fillText(`${formatNumber(buried)} links`, 72, 290)

  const span = `${formatYear(oldest)}–${formatYear(newest)}`
  ctx.fillStyle = '#ff7a2a'
  ctx.font = '500 28px Cinzel, Fraunces, Georgia, serif'
  ctx.fillText(span, 72, 350)

  ctx.fillStyle = '#b7ad9c'
  ctx.font = '400 22px "IBM Plex Sans", system-ui, sans-serif'
  const line = `Kept ${formatNumber(kept)}   ·   Read soon ${formatNumber(soon)}   ·   Opened ${formatNumber(opened)}   ·   ${formatDuration(elapsedMs)}`
  ctx.fillText(line, 72, 430)

  ctx.fillStyle = '#7a7388'
  ctx.font = '400 18px "IBM Plex Sans", system-ui, sans-serif'
  ctx.fillText(`Started with ${formatNumber(total)}. File never left this browser.`, 72, 540)
}

export function certificatePath({ buried, oldest, newest }) {
  const from = formatYear(oldest).replace(/[^0-9]/g, '') || '0'
  const to = formatYear(newest).replace(/[^0-9]/g, '') || '0'
  const count = Math.max(0, Number(buried) || 0)
  return `/laid/${count}/${from}-${to}`
}

export function parseCertificatePath(buried, span) {
  const count = Math.max(0, Number(String(buried || '').replace(/[^\d]/g, '')) || 0)
  const parts = String(span || '').split(/[-–—]/).map((p) => p.replace(/[^\d]/g, '')).filter(Boolean)
  return { buried: count, from: parts[0] || '', to: parts[1] || parts[0] || '' }
}

export function downloadCanvas(canvas, filename) {
  canvas.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }, 'image/png')
}
