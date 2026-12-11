import { describe, expect, it } from 'vitest'
import { buildReport, countsByStatus } from './report.js'

describe('buildReport', () => {
  it('counts age, domains, and duplicates', () => {
    const now = Date.parse('2026-08-15T00:00:00.000Z')
    const items = [
      { url: 'https://medium.com/a', domain: 'medium.com', addedAt: '2018-01-01T00:00:00.000Z', title: 'A' },
      { url: 'https://medium.com/b', domain: 'medium.com', addedAt: '2025-01-01T00:00:00.000Z', title: 'B' },
      { url: 'https://medium.com/a', domain: 'medium.com', addedAt: '2018-01-01T00:00:00.000Z', title: 'A copy' },
      { url: 'https://github.com/x', domain: 'github.com', addedAt: null, title: 'github.com' },
    ]
    const report = buildReport(items, now)
    expect(report.total).toBe(4)
    expect(report.duplicates).toBe(1)
    expect(report.olderThan3y).toBe(2)
    expect(report.olderThan5y).toBe(2)
    expect(report.topDomains[0]).toEqual({ domain: 'medium.com', count: 3 })
    expect(report.emptyTitles).toBe(1)
  })
})

describe('countsByStatus', () => {
  it('treats keep/soon/opened/deleted as resolved', () => {
    const items = [
      { status: 'inbox' },
      { status: 'inbox' },
      { status: 'keep' },
      { status: 'deleted' },
      { status: 'soon' },
    ]
    const counts = countsByStatus(items)
    expect(counts.remaining).toBe(2)
    expect(counts.resolved).toBe(3)
  })
})
