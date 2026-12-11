import { describe, expect, it } from 'vitest'
import { BACKUP_LIMIT, flatten, pushBackupRecord, shouldReplaceBaseline } from './tree.js'

const tree = [{ id: '0', children: [{ id: '1', title: 'Bar', children: [] }] }]
const other = [{ id: '0', children: [{ id: '1', title: 'Bar', children: [{ id: '11', url: 'https://a.example/' }] }] }]

describe('flatten last opened', () => {
  const items = flatten([
    {
      id: '0',
      children: [
        { id: '11', parentId: '1', title: 'Used', url: 'https://a.example/', dateLastUsed: Date.parse('2026-01-01') },
        { id: '12', parentId: '1', title: 'Quiet', url: 'https://b.example/' },
      ],
    },
  ])

  it('reports a bookmark opened from the bookmarks menu', () => {
    expect(items.find((it) => it.chromeId === '11').neverOpened).toBe(false)
    expect(items.find((it) => it.chromeId === '11').lastVisitAt).toMatch(/^2026-01-01/)
  })

  it('leaves an absent dateLastUsed unknown rather than claiming never opened', () => {
    // Chrome only sets dateLastUsed for opens through the bookmarks UI, so a
    // bookmark visited daily by typing its URL still has none. Reporting that
    // as "never opened" would tell people to delete links they use.
    const quiet = items.find((it) => it.chromeId === '12')
    expect(quiet.neverOpened).toBe(null)
    expect(quiet.lastVisitAt).toBe(null)
  })

  it('keeps unknown items eligible for the visit-history lookup', () => {
    // SessionContext selects on `neverOpened == null`; a boolean here would
    // silently make the history path unreachable.
    const eligible = items.filter((it) => it.lastVisitAt == null && it.neverOpened == null)
    expect(eligible.map((it) => it.chromeId)).toEqual(['12'])
  })
})

describe('shouldReplaceBaseline', () => {
  it('never replaces a valid backup with an empty tree', () => {
    expect(shouldReplaceBaseline({ tree }, [])).toBe(false)
  })

  it('accepts the first valid snapshot', () => {
    expect(shouldReplaceBaseline(null, tree)).toBe(true)
    expect(shouldReplaceBaseline({ tree: [] }, tree)).toBe(true)
  })

  it('does not clobber a valid baseline with a later valid tree', () => {
    expect(shouldReplaceBaseline({ tree }, other)).toBe(false)
  })
})

describe('pushBackupRecord', () => {
  it('ignores invalid incoming trees', () => {
    expect(pushBackupRecord([{ id: 'a', tree }], { id: 'b', tree: [] })).toEqual([{ id: 'a', tree }])
  })

  it('keeps a ring of snapshots instead of a single slot', () => {
    let list = []
    for (let i = 0; i < 7; i += 1) {
      list = pushBackupRecord(list, { id: `t${i}`, tree, treeCount: 2, at: `2026-01-0${i + 1}` })
    }
    expect(list).toHaveLength(BACKUP_LIMIT)
    expect(list.map((row) => row.id)).toEqual(['t2', 't3', 't4', 't5', 't6'])
  })
})
