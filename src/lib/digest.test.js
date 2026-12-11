import { describe, expect, it } from 'vitest'
import { buildDigest, scanEta } from './digest.js'

describe('buildDigest', () => {
  it('counts dead, moved, and never-opened without treating blocked as gone', () => {
    const now = Date.parse('2026-08-15T00:00:00.000Z')
    const items = [
      { id: 'a', health: 'gone', healthAt: '2026-08-01T00:00:00.000Z' },
      { id: 'b', health: 'moved', healthAt: '2026-08-10T00:00:00.000Z' },
      { id: 'c', health: 'blocked' },
      { id: 'd', health: 'alive', neverOpened: true, addedAt: '2018-01-01T00:00:00.000Z' },
      { id: 'e', health: 'gone', healthAt: '2025-01-01T00:00:00.000Z' },
    ]
    const digest = buildDigest(items, { now, previousHealth: { a: 'alive', e: 'gone' } })
    expect(digest.gone).toBe(2)
    expect(digest.moved).toBe(1)
    expect(digest.blocked).toBe(1)
    expect(digest.diedThisMonth).toBe(2)
    expect(digest.neverOpened3y).toBe(1)
  })
})

describe('scanEta', () => {
  it('waits for the first result before guessing a duration', () => {
    expect(scanEta({ checked: 0, total: 400, startedAt: 0 })).toMatchObject({ label: 'Starting…' })
  })

  it('projects remaining time from the rate so far', () => {
    const eta = scanEta({
      checked: 40,
      total: 400,
      startedAt: 0,
      now: 10_000,
    })
    expect(eta.label).toMatch(/left/)
    expect(eta.remainingMs).toBe(90_000)
  })
})
