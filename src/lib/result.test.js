import { describe, expect, it } from 'vitest'
import { isInflightTransaction, isMutationOutcome, resultFromTransaction, resultMessage } from './chrome.js'

describe('resultMessage', () => {
  it('still reads as a restore when nothing had to be recreated', () => {
    const msg = resultMessage({ ok: true, restored: 0, failed: [] })
    expect(msg).toMatch(/^Restored 0 bookmarks in Chrome\./)
    expect(msg).not.toMatch(/Removed/)
  })

  it('does not call an already-restored transaction an apply', () => {
    const msg = resultMessage({ ok: true, idempotent: true, restored: 0 })
    expect(msg).toMatch(/Restored/)
    expect(msg).not.toMatch(/Already applied/)
  })

  it('names the fallback folder when a restore relocated something', () => {
    const msg = resultMessage({
      restored: 2,
      relocated: [{ landedInLabel: 'Other bookmarks' }],
    })
    expect(msg).toContain('Restored 2 bookmarks')
    expect(msg).toContain('Other bookmarks')
  })

  it('reports an apply with counts, already-gone, and failures', () => {
    const msg = resultMessage({ removed: 1200, alreadyGone: 3, failed: [{ chromeId: '9' }] })
    expect(msg).toBe('Removed 1,200 from Chrome. 3 had already been deleted in Chrome. 1 failed.')
  })
})

describe('resultFromTransaction', () => {
  it('rebuilds an apply result so a reload can show what happened', () => {
    const shown = resultFromTransaction({
      state: 'completed',
      completed: [{ chromeId: '1' }, { chromeId: '2' }],
      satisfied: [{ chromeId: '9' }],
      failed: [],
    })
    expect(resultMessage(shown)).toContain('Removed 2 from Chrome.')
    expect(resultMessage(shown)).toContain('already been deleted')
  })

  it('does not treat a ping as a mutation outcome', () => {
    expect(isMutationOutcome({ ok: true, type: 'result', transaction: { id: 't1' } })).toBe(false)
    expect(isMutationOutcome({ ok: true, backup: { id: 't1' }, removed: 1 })).toBe(true)
  })

  it('is empty with no result', () => {
    expect(resultMessage(null)).toBe('')
  })
})

describe('isInflightTransaction', () => {
  it('is true only while a transaction can still be resumed', () => {
    expect(isInflightTransaction({ state: 'prepared' })).toBe(true)
    expect(isInflightTransaction({ state: 'applying' })).toBe(true)
    expect(isInflightTransaction({ state: 'partial' })).toBe(true)
    expect(isInflightTransaction({ state: 'completed' })).toBe(false)
    expect(isInflightTransaction({ state: 'restored' })).toBe(false)
    expect(isInflightTransaction(null)).toBe(false)
  })
})
