import { describe, expect, it } from 'vitest'
import { filterItems, matchesQuery } from './search.js'

const items = [
  { id: '1', title: 'Docs', url: 'https://react.dev/', domain: 'react.dev', folder: 'Work', status: 'inbox', health: 'alive' },
  { id: '2', title: 'Old blog', url: 'https://gone.example/', domain: 'gone.example', folder: '', status: 'inbox', health: 'gone', neverOpened: true, addedAt: '2018-01-01T00:00:00.000Z' },
  { id: '3', title: 'Keep', url: 'https://keep.example/', domain: 'keep.example', status: 'keep', health: 'alive' },
]

describe('filterItems', () => {
  it('searches title, url, domain, and folder', () => {
    expect(matchesQuery(items[0], 'react')).toBe(true)
    expect(filterItems(items, { q: 'gone' }).map((it) => it.id)).toEqual(['2'])
  })

  it('filters health, never-opened, and age', () => {
    const now = Date.parse('2026-08-15T00:00:00.000Z')
    expect(filterItems(items, { health: 'gone' }).map((it) => it.id)).toEqual(['2'])
    expect(filterItems(items, { neverOpened: true }).map((it) => it.id)).toEqual(['2'])
    expect(filterItems(items, { olderYears: 5, status: 'inbox' }, now).map((it) => it.id)).toEqual(['2'])
  })
})
