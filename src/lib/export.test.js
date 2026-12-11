import { describe, expect, it } from 'vitest'
import { toCsv, toNetscapeHtml } from './export.js'

describe('toNetscapeHtml', () => {
  it('rebuilds nested folders', () => {
    const html = toNetscapeHtml([
      { title: 'A', url: 'https://a.example/', folder: 'Work/Tools', tags: ['dev'] },
      { title: 'B', url: 'https://b.example/', folder: 'Work' },
    ])
    expect(html).toContain('<H3 ADD_DATE="')
    expect(html).toContain('Work')
    expect(html).toContain('Tools')
    expect(html).toContain('TAGS="dev"')
    expect(html.indexOf('Work')).toBeLessThan(html.indexOf('Tools'))
  })
})

describe('toCsv', () => {
  it('includes tags', () => {
    const csv = toCsv([{ title: 'A', url: 'https://a.example/', domain: 'a.example', addedAt: '', folder: '', status: 'keep', tags: ['x', 'y'] }])
    expect(csv.split('\n')[0]).toContain('tags')
    expect(csv).toContain('x|y')
  })
})
