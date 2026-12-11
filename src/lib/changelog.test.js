import { describe, expect, it } from 'vitest'
import {
  CHANGE_LOG_ENTRY_LIMIT,
  CHANGE_LOG_TX_LIMIT,
  mergeChangeLog,
  transactionLogEntries,
  trimChangeLog,
} from '../db/session.js'

describe('mergeChangeLog', () => {
  it('does not duplicate the same tx, chrome id, and op', () => {
    const first = mergeChangeLog([], [
      { transactionId: 't1', chromeId: '11', op: 'remove', title: 'A' },
    ])
    const second = mergeChangeLog(first, [
      { transactionId: 't1', chromeId: '11', op: 'remove', title: 'A again' },
      { transactionId: 't1', chromeId: '12', op: 'remove', title: 'B' },
    ])
    expect(second).toHaveLength(2)
    expect(second[0].title).toBe('A')
  })

  it('logs restores as a separate op from the original delete', () => {
    const tx = {
      id: 't1',
      restoreState: 'completed',
      restoredAt: '2026-08-23T00:00:00.000Z',
      completed: [
        { chromeId: '11', op: 'remove', title: 'A', restoredId: '77' },
      ],
    }
    const restores = transactionLogEntries(tx)
    expect(restores).toHaveLength(1)
    expect(restores[0].op).toBe('restore')
    const mixed = mergeChangeLog(
      [{ transactionId: 't1', chromeId: '11', op: 'remove' }],
      restores,
    )
    expect(mixed.map((row) => row.op).sort()).toEqual(['remove', 'restore'])
  })
})

describe('trimChangeLog', () => {
  function entries(txId, count) {
    return Array.from({ length: count }, (_, i) => ({ transactionId: txId, chromeId: String(i), op: 'remove' }))
  }

  it('keeps everything under the caps', () => {
    const log = [...entries('t1', 3), ...entries('t2', 3)]
    expect(trimChangeLog(log)).toEqual(log)
  })

  it('drops the oldest transactions once past the transaction cap', () => {
    const log = Array.from({ length: CHANGE_LOG_TX_LIMIT + 4 }, (_, i) => entries(`t${i}`, 2)).flat()
    const kept = trimChangeLog(log)
    const ids = [...new Set(kept.map((row) => row.transactionId))]
    expect(ids).toHaveLength(CHANGE_LOG_TX_LIMIT)
    expect(ids).not.toContain('t0')
    expect(ids[ids.length - 1]).toBe(`t${CHANGE_LOG_TX_LIMIT + 3}`)
  })

  // A transaction trimmed in half would be re-offered whole by the next
  // reconnect and grow straight back, so a transaction is kept or dropped
  // entire — including a newest one that is bigger than the entry cap.
  it('never splits a transaction', () => {
    const log = [...entries('old', 10), ...entries('new', CHANGE_LOG_ENTRY_LIMIT + 50)]
    const kept = trimChangeLog(log)
    expect(kept).toHaveLength(CHANGE_LOG_ENTRY_LIMIT + 50)
    expect(new Set(kept.map((row) => row.transactionId))).toEqual(new Set(['new']))
  })

  it('re-trimming a trimmed log is a no-op', () => {
    const log = Array.from({ length: CHANGE_LOG_TX_LIMIT + 4 }, (_, i) => entries(`t${i}`, 2)).flat()
    const once = trimChangeLog(log)
    expect(trimChangeLog(once)).toEqual(once)
  })
})
