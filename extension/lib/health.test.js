import { describe, expect, it } from 'vitest'
import { classifyHealth, HEALTH } from './health.js'

describe('classifyHealth', () => {
  it('marks 404 and 410 as gone, never as a false alive', () => {
    expect(classifyHealth({ status: 404 }).health).toBe(HEALTH.GONE)
    expect(classifyHealth({ status: 410 }).health).toBe(HEALTH.GONE)
  })

  it('marks auth, forbidden, and challenge pages as blocked', () => {
    expect(classifyHealth({ status: 401 }).health).toBe(HEALTH.BLOCKED)
    expect(classifyHealth({ status: 403 }).health).toBe(HEALTH.BLOCKED)
    expect(classifyHealth({ status: 200, ok: true, bodyStart: 'Just a moment...' }).health).toBe(HEALTH.BLOCKED)
  })

  it('marks host-changing redirects as moved', () => {
    const res = classifyHealth({
      status: 200,
      ok: true,
      redirected: true,
      url: 'https://old.example/a',
      finalUrl: 'https://new.example/a',
    })
    expect(res.health).toBe(HEALTH.MOVED)
    expect(res.finalUrl).toBe('https://new.example/a')
  })

  it('keeps same-host redirects alive', () => {
    expect(
      classifyHealth({
        status: 200,
        ok: true,
        redirected: true,
        url: 'https://example.com/a',
        finalUrl: 'https://www.example.com/a',
      }).health,
    ).toBe(HEALTH.ALIVE)
  })

  it('never treats timeouts or 5xx as gone', () => {
    expect(classifyHealth({ error: 'timeout' }).health).toBe(HEALTH.UNCERTAIN)
    expect(classifyHealth({ status: 502 }).health).toBe(HEALTH.UNCERTAIN)
  })
})
