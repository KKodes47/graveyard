import { describe, expect, it } from 'vitest'
import { cacheFresh, mapPool, readPrefix } from './scan.js'

describe('readPrefix', () => {
  it('stops after the byte cap instead of keeping the full body', async () => {
    const payload = 'x'.repeat(8000)
    const text = await readPrefix(new Response(payload), 1500)
    expect(text.length).toBe(1500)
  })
})

describe('cacheFresh', () => {
  it('treats a result from this hour as reusable', () => {
    const now = Date.parse('2026-08-23T12:00:00.000Z')
    expect(cacheFresh({ checkedAt: '2026-08-23T11:00:00.000Z' }, now)).toBe(true)
    expect(cacheFresh({ checkedAt: '2026-08-21T12:00:00.000Z' }, now)).toBe(false)
  })
})

describe('mapPool', () => {
  it('runs a bounded pool and can stop early', async () => {
    const seen = []
    let stop = false
    const out = await mapPool(
      [1, 2, 3, 4, 5],
      2,
      async (n) => {
        seen.push(n)
        if (n >= 3) stop = true
        return n * 10
      },
      async () => stop,
    )
    expect(seen.length).toBeLessThan(5)
    expect(out.filter((v) => v != null).every((v) => v >= 10)).toBe(true)
  })
})
