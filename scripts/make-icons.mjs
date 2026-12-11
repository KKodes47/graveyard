// Rasterises the Graveyard mark (public/favicon.svg) to the PNG sizes the
// Chrome Web Store and Firefox AMO require. No dependencies: shapes are
// supersampled by hand and the PNG is encoded with node's own zlib.
//
//   node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension', 'icons')
// Small icons sit in the toolbar, where a logo floating inside a card reads as
// a dark blob. Zoom the mark so it fills the frame at those sizes; leave the
// large ones composed as a proper card.
const SIZES = [
  { size: 16, zoom: 1.34, radius: 11 },
  { size: 32, zoom: 1.26, radius: 13 },
  { size: 48, zoom: 1.12, radius: 15 },
  { size: 128, zoom: 1, radius: 16 },
]
const SS = 8 // supersampling factor

// Palette lifted from src/index.css so the icon can never drift from the app.
const BG = [0x12, 0x14, 0x2a]
const EMBER = [0xff, 0x7a, 0x2a]
const BONE = [0xef, 0xe6, 0xd4]
const PLINTH = [0xd9, 0xcb, 0xb0]

// Mark geometry in the favicon's 64x64 viewBox.
const VB = 64
// The mark is not centred in its own viewBox (the stone sits left, the moon
// top-right), so zoom about the mark's centre or the moon clips the frame.
const MARK_CX = 36.5
const MARK_CY = 34

function inRoundedRect(x, y, w, h, r) {
  if (x < 0 || y < 0 || x > w || y > h) return false
  const cx = Math.min(Math.max(x, r), w - r)
  const cy = Math.min(Math.max(y, r), h - r)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r
}

function inRect(x, y, x0, y0, x1, y1) {
  return x >= x0 && x < x1 && y >= y0 && y < y1
}

function inEllipse(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx
  const dy = (y - cy) / ry
  return dx * dx + dy * dy <= 1
}

// The card is measured in raw canvas space so its corners stay square to the
// frame; the mark is measured in zoomed space so it can grow inside it.
function sample(rawX, rawY, zoom, radius) {
  if (!inRoundedRect(rawX, rawY, VB, VB, radius)) return null
  const x = MARK_CX + (rawX - VB / 2) / zoom
  const y = MARK_CY + (rawY - VB / 2) / zoom

  // Waning moon: a disc with a bite taken out, so it reads as a crescent
  // rather than a dot at 16px.
  if (inEllipse(x, y, 46, 26, 9, 9) && !inEllipse(x, y, 41.5, 22.5, 8, 8)) return EMBER

  // Plinth the stone sits on.
  if (inRect(x, y, 24, 50, 40, 54)) return PLINTH
  // Ground bar.
  if (inRect(x, y, 18, 47, 46, 50)) return BONE
  // Stone body and its arched top.
  if (inRect(x, y, 21, 28, 43, 47)) return BONE
  if (y < 28 && inEllipse(x, y, 32, 28, 11, 14)) return BONE

  return BG
}

function renderRGBA(size, zoom, radius) {
  const px = Buffer.alloc(size * size * 4)
  const step = VB / (size * SS)
  for (let py = 0; py < size; py += 1) {
    for (let pxi = 0; pxi < size; pxi += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const vx = (pxi * SS + sx + 0.5) * step
          const vy = (py * SS + sy + 0.5) * step
          const c = sample(vx, vy, zoom, radius)
          if (c) {
            r += c[0]
            g += c[1]
            b += c[2]
            a += 255
          }
        }
      }
      const n = SS * SS
      const i = (py * size + pxi) * 4
      const cover = a / (255 * n)
      // Un-premultiply so edge pixels keep their colour instead of going dark.
      px[i] = cover ? Math.round(r / (n * cover)) : 0
      px[i + 1] = cover ? Math.round(g / (n * cover)) : 0
      px[i + 2] = cover ? Math.round(b / (n * cover)) : 0
      px[i + 3] = Math.round(a / n)
    }
  }
  return px
}

const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const { size, zoom, radius } of SIZES) {
  const file = path.join(OUT, `icon-${size}.png`)
  writeFileSync(file, encodePng(size, renderRGBA(size, zoom, radius)))
  console.log(`wrote ${path.relative(process.cwd(), file)}`)
}
