import { describe, expect, it } from 'vitest'
import { duplicateGroups, extrasForAll, extrasForGroup, pickKeeper, planDuplicateAction } from './duplicates.js'

const items = [
  { id: '1', url: 'https://www.example.com/a', addedAt: '2018-01-01', folder: 'Work', status: 'inbox' },
  { id: '2', url: 'https://example.com/a', addedAt: '2024-01-01', folder: 'Bookmarks bar', status: 'inbox' },
  { id: '3', url: 'https://example.com/a', addedAt: '2020-01-01', folder: 'Work', status: 'inbox' },
  { id: '4', url: 'https://other.example/x', addedAt: '2020-01-01', folder: '', status: 'inbox' },
]

describe('duplicateGroups', () => {
  it('groups normalized urls', () => {
    const groups = duplicateGroups(items)
    expect(groups).toHaveLength(1)
    expect(groups[0].items).toHaveLength(3)
  })
})

describe('extrasForAll inbox-only', () => {
  it('keeps the oldest copy', () => {
    const { extras } = extrasForAll(duplicateGroups(items), 'oldest')
    expect(extras.map((it) => it.id).sort()).toEqual(['2', '3'])
  })

  it('keeps the bookmark bar copy', () => {
    const { extras } = extrasForAll(duplicateGroups(items), 'bar')
    expect(extras.some((it) => it.id === '2')).toBe(false)
    expect(extras).toHaveLength(2)
  })

  it('keeps one per folder', () => {
    const { extras } = extrasForAll(duplicateGroups(items), 'folder-each')
    expect(extras).toHaveLength(1)
    expect(extras[0].folder).toBe('Work')
  })
})

describe('mixed statuses', () => {
  const mixed = [
    { id: 'k', url: 'https://example.com/a', addedAt: '2017-01-01', folder: 'Work', status: 'keep' },
    { id: 'o', url: 'https://example.com/a', addedAt: '2018-01-01', folder: 'Read', status: 'opened' },
    { id: 'i1', url: 'https://example.com/a', addedAt: '2019-01-01', folder: 'Work', status: 'inbox' },
    { id: 'i2', url: 'https://example.com/a', addedAt: '2024-01-01', folder: 'Bookmarks bar', status: 'inbox' },
    { id: 'd', url: 'https://example.com/a', addedAt: '2016-01-01', folder: 'Old', status: 'deleted' },
    { id: 's', url: 'https://example.com/a', addedAt: '2021-01-01', folder: 'Later', status: 'soon' },
  ]

  it('oldest never silently deletes Keep or Open', () => {
    const { extras, conflicts } = extrasForGroup(duplicateGroups(mixed)[0], 'oldest')
    expect(extras.every((it) => it.status === 'inbox')).toBe(true)
    expect(extras.map((it) => it.id).sort()).toEqual(['i1', 'i2'])
    expect(conflicts[0].reason).toBe('multiple-explicit-keepers')
    expect(conflicts[0].items.map((it) => it.id).sort()).toEqual(['k', 'o'])
  })

  it('bar never silently deletes Keep or Open', () => {
    const { extras } = extrasForGroup(duplicateGroups(mixed)[0], 'bar')
    expect(extras.every((it) => it.status === 'inbox')).toBe(true)
    expect(extras.some((it) => it.id === 'k' || it.id === 'o')).toBe(false)
  })

  it('folder-each leaves explicit keepers and only drops inbox extras', () => {
    const { extras } = extrasForGroup(duplicateGroups(mixed)[0], 'folder-each')
    expect(extras.map((it) => it.id)).toEqual(['i1'])
    expect(extras.some((it) => it.status !== 'inbox')).toBe(false)
  })

  it('planDuplicateAction ignores already deleted and soon items', () => {
    const { extras } = planDuplicateAction(mixed, 'oldest')
    expect(extras.every((it) => it.status === 'inbox')).toBe(true)
    expect(extras.some((it) => it.id === 'd' || it.id === 's')).toBe(false)
  })

  it('a single Keep is the protected keeper for oldest', () => {
    const group = duplicateGroups([
      { id: 'k', url: 'https://example.com/a', addedAt: '2020-01-01', folder: 'Work', status: 'keep' },
      { id: 'i', url: 'https://example.com/a', addedAt: '2018-01-01', folder: 'Old', status: 'inbox' },
    ])[0]
    expect(pickKeeper(group, 'oldest').id).toBe('k')
    const { extras, conflicts } = extrasForGroup(group, 'oldest')
    expect(conflicts).toHaveLength(0)
    expect(extras.map((it) => it.id)).toEqual(['i'])
  })
})
