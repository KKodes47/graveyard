import { describe, expect, it } from 'vitest'
import { applyPayload, emptyFolderCandidates, proposedDeletions, reconcileItems, summarizeApply } from './chrome.js'

const items = [
  { id: 'a', status: 'deleted', chromeId: '11', title: 'Gone', url: 'https://a.example/' },
  { id: 'b', status: 'keep', chromeId: '12', title: 'Stay', url: 'https://b.example/' },
  { id: 'c', status: 'inbox', chromeId: '13', title: 'Wait', url: 'https://c.example/' },
  { id: 'd', status: 'deleted', title: 'File only', url: 'https://d.example/' },
]

describe('summarizeApply', () => {
  it('only proposes chrome deletions', () => {
    expect(proposedDeletions(items)).toHaveLength(1)
    const summary = summarizeApply(items, [
      { chromeId: '1', urlCount: 0, system: true },
      { chromeId: '88', urlCount: 0, title: 'Empty' },
    ])
    expect(summary.connected).toBe(true)
    expect(summary.deletions).toHaveLength(1)
    expect(summary.leave).toHaveLength(1)
    expect(summary.undecided).toHaveLength(1)
    expect(emptyFolderCandidates([
      { chromeId: '1', urlCount: 0, system: true },
      { chromeId: '88', urlCount: 0, title: 'Empty' },
    ])).toHaveLength(1)
  })

  it('omits empty folders unless asked', () => {
    const folders = [{ chromeId: '88', urlCount: 0, title: 'Empty' }]
    expect(applyPayload(items, folders).emptyFolders).toHaveLength(0)
    expect(applyPayload(items, folders, { removeEmpty: true }).emptyFolders).toEqual([{ chromeId: '88' }])
    expect(applyPayload(items, folders, { removeEmpty: true }).deletions).toEqual([{ chromeId: '11' }])
  })
})

describe('reconcileItems', () => {
  it('marks deleted chrome ids missing after apply and remaps restored ids', () => {
    const local = [
      { id: 'a', status: 'deleted', chromeId: '11', title: 'Gone' },
      { id: 'b', status: 'keep', chromeId: '12', title: 'Stay' },
    ]
    const afterApply = reconcileItems(local, [{ chromeId: '12', chromeParentId: '1' }])
    expect(afterApply[0].applied).toBe(true)
    expect(afterApply[0].chromeMissing).toBe(true)
    expect(afterApply[1].chromeMissing).toBe(false)
    const afterRestore = reconcileItems(afterApply, [{ chromeId: '99', chromeParentId: '1' }], { 11: '99' })
    expect(afterRestore[0].chromeId).toBe('99')
    expect(afterRestore[0].applied).toBe(false)
    expect(afterRestore[0].status).toBe('inbox')
  })
})
