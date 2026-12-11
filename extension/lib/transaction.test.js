import { describe, expect, it } from 'vitest'
import {
  applyResult,
  canApply,
  canRestore,
  capTxById,
  createApplyTransaction,
  finalizeApply,
  markRestoreProgress,
  mergeTx,
  recordFailure,
  recordSatisfied,
  recordSuccess,
  remainingFailed,
  remainingOps,
} from './transaction.js'
import { shouldReplaceBaseline } from './tree.js'
import { sortRestoreOps, snapshotCreatePlan } from './restore.js'

const tree = [
  {
    id: '0',
    children: [
      {
        id: '1',
        title: 'Bar',
        parentId: '0',
        children: [{ id: '11', parentId: '1', title: 'A', url: 'https://a.example/', index: 0 }],
      },
    ],
  },
]

function planned() {
  return [
    { op: 'remove', chromeId: '11', parentId: '1', index: 0, title: 'A', url: 'https://a.example/', depth: 1 },
    { op: 'remove', chromeId: '12', parentId: '1', index: 1, title: 'B', url: 'https://b.example/', depth: 1 },
  ]
}

describe('createApplyTransaction', () => {
  it('refuses an empty tree before any mutation', () => {
    expect(() => createApplyTransaction({ id: 't', tree: [], planned: planned() })).toThrow(/empty/)
  })

  it('starts prepared with separate planned ops', () => {
    const tx = createApplyTransaction({ id: 't1', tree, planned: planned() })
    expect(tx.state).toBe('prepared')
    expect(tx.completed).toEqual([])
    expect(tx.planned).toHaveLength(2)
    expect(tx.treeCount).toBeGreaterThan(0)
  })
})

describe('journaling', () => {
  it('does not retry a planned op that was already gone', () => {
    let tx = createApplyTransaction({ id: 't1', tree, planned: planned() })
    tx = recordSatisfied(tx, { ...planned()[0], alreadyGone: true })
    expect(remainingOps(tx).map((op) => op.chromeId)).toEqual(['12'])
  })

  it('does not count a deletion until success is recorded', () => {
    let tx = createApplyTransaction({ id: 't1', tree, planned: planned() })
    tx = recordFailure(tx, planned()[0], 'boom')
    expect(applyResult(tx).removed).toBe(0)
    expect(tx.failed).toHaveLength(1)
    tx = recordSuccess(tx, planned()[1])
    expect(applyResult(tx).removed).toBe(1)
    expect(remainingOps(tx).map((op) => op.chromeId)).toEqual(['11'])
  })

  it('finalize is completed only when every planned op succeeded', () => {
    let tx = createApplyTransaction({ id: 't1', tree, planned: planned() })
    tx = recordSuccess(tx, planned()[0])
    tx = finalizeApply(tx)
    expect(tx.state).toBe('partial')
    tx = recordSuccess(tx, planned()[1])
    tx = finalizeApply(tx)
    expect(tx.state).toBe('completed')
    expect(canApply(tx).idempotent).toBe(true)
  })

  it('stays partial when a missing bookmark failed without a planned op', () => {
    let tx = createApplyTransaction({ id: 't1', tree, planned: [planned()[0]] })
    tx = recordSuccess(tx, planned()[0])
    tx = { ...tx, failed: [{ chromeId: '999', op: 'remove', error: 'missing' }] }
    tx = finalizeApply(tx)
    expect(tx.state).toBe('partial')
    expect(remainingFailed(tx)).toHaveLength(1)
    expect(canApply(tx).resume).toBe(true)
  })
})

describe('mergeTx', () => {
  it('ignores a journal from a different transaction', () => {
    const base = createApplyTransaction({ id: 't1', tree, planned: planned() })
    const mixed = mergeTx(base, { id: 't2', completed: planned(), state: 'completed' })
    expect(mixed.completed).toEqual([])
    expect(mixed.id).toBe('t1')
  })

  it('applies a journal for the same id and keeps the tree', () => {
    const base = createApplyTransaction({ id: 't1', tree, planned: planned() })
    const mixed = mergeTx(base, { id: 't1', state: 'applying', completed: [planned()[0]] })
    expect(mixed.state).toBe('applying')
    expect(mixed.completed).toHaveLength(1)
    expect(mixed.tree).toBe(tree)
  })
})

describe('capTxById', () => {
  it('keeps the newest five plus the current id', () => {
    const byId = {}
    for (let i = 0; i < 8; i += 1) {
      byId[`t${i}`] = { id: `t${i}`, updatedAt: `2026-01-0${i + 1}` }
    }
    const capped = capTxById(byId, 't0')
    expect(Object.keys(capped)).toHaveLength(6)
    expect(capped.t0).toBeTruthy()
    expect(capped.t7).toBeTruthy()
    expect(capped.t1).toBeFalsy()
  })
})

describe('idempotent apply/restore', () => {
  it('blocks a second apply of a completed transaction', () => {
    let tx = createApplyTransaction({ id: 't1', tree, planned: planned() })
    tx = recordSuccess(tx, planned()[0])
    tx = recordSuccess(tx, planned()[1])
    tx = finalizeApply(tx)
    expect(canApply(tx)).toMatchObject({ ok: false, idempotent: true })
  })

  it('starts a new batch when a completed tx is sent new deletions', () => {
    let tx = createApplyTransaction({ id: 't1', tree, planned: planned() })
    tx = recordSuccess(tx, planned()[0])
    tx = recordSuccess(tx, planned()[1])
    tx = finalizeApply(tx)
    expect(canApply(tx, { deletions: [{ chromeId: '50' }] })).toMatchObject({
      ok: true,
      reason: 'new-batch',
    })
  })

  it('restore replays only completed ops and is idempotent after success', () => {
    let tx = createApplyTransaction({ id: 't1', tree, planned: planned() })
    tx = recordSuccess(tx, planned()[0])
    tx = recordFailure(tx, planned()[1], 'nope')
    tx = finalizeApply(tx)
    expect(canRestore(tx).ok).toBe(true)
    const ops = sortRestoreOps(tx.completed)
    expect(ops).toHaveLength(1)
    expect(ops[0].chromeId).toBe('11')
    tx = markRestoreProgress(tx, {
      idMap: { 11: '101' },
      restoredOps: [{ chromeId: '11', restoredId: '101' }],
      failed: [],
      done: true,
    })
    expect(tx.restoreState).toBe('completed')
    expect(tx.state).toBe('restored')
    expect(canRestore(tx).idempotent).toBe(true)
  })
})

describe('backup replacement', () => {
  it('never replaces a valid backup with an empty tree', () => {
    const existing = createApplyTransaction({ id: 't1', tree, planned: planned() })
    expect(shouldReplaceBaseline(existing, [])).toBe(false)
    expect(shouldReplaceBaseline(existing, tree)).toBe(false)
    expect(shouldReplaceBaseline(null, tree)).toBe(true)
  })
})

describe('folder restore order', () => {
  it('creates parents before children from a snapshot', () => {
    const nested = [
      {
        id: '0',
        children: [
          {
            id: '1',
            parentId: '0',
            title: 'Bar',
            children: [
              {
                id: '20',
                parentId: '1',
                title: 'Work',
                children: [{ id: '21', parentId: '20', title: 'Tools', children: [{ id: '22', parentId: '21', title: 'A', url: 'https://a.example/' }] }],
              },
            ],
          },
        ],
      },
    ]
    const plan = snapshotCreatePlan(nested)
    const idx = (id) => plan.findIndex((op) => op.chromeId === id)
    expect(idx('20')).toBeLessThan(idx('21'))
    expect(idx('21')).toBeLessThan(idx('22'))
  })
})

describe('relocation journaling', () => {
  const base = {
    id: 'tx-1',
    completed: [{ chromeId: '10', op: 'remove', url: 'https://a.example/', title: 'A' }],
    idMap: {},
  }
  const landing = { chromeId: '10', landedIn: '2', landedInLabel: 'Other bookmarks', requestedParentId: '99' }

  it('keeps relocations on the transaction so a worker restart cannot lose them', () => {
    const tx = markRestoreProgress(base, {
      idMap: { 10: '77' },
      restoredOps: [{ chromeId: '10', restoredId: '77' }],
      failed: [],
      relocated: [landing],
      done: true,
    })
    expect(tx.restoreRelocated).toEqual([landing])
  })

  it('does not duplicate a landing when a restore resumes', () => {
    const first = markRestoreProgress(base, { idMap: {}, restoredOps: [], failed: [], relocated: [landing], done: false })
    const second = markRestoreProgress(first, { idMap: {}, restoredOps: [], failed: [], relocated: [landing], done: true })
    expect(second.restoreRelocated).toHaveLength(1)
  })

  it('leaves the list alone when nothing moved', () => {
    const tx = markRestoreProgress(base, { idMap: {}, restoredOps: [], failed: [], done: true })
    expect(tx.restoreRelocated).toEqual([])
  })
})

describe('a bookmark deleted in Chrome before Apply', () => {
  // planOperations() cannot capture a node that is already gone. Recording it
  // as failed pinned the transaction in 'partial' forever, because a vanished
  // node can never be captured on a retry either. It is now recorded as a
  // satisfied success instead.
  const satisfied = { chromeId: '99', op: 'remove', alreadyGone: true, satisfiedAtPlan: true }

  it('counts as done, so the transaction can complete', () => {
    let tx = {
      id: 'tx-1',
      state: 'applying',
      planned: [{ chromeId: '10', op: 'remove' }],
      completed: [{ chromeId: '10', op: 'remove' }],
      failed: [],
    }
    tx = recordSatisfied(tx, satisfied)
    expect(remainingFailed(tx)).toHaveLength(0)
    expect(finalizeApply(tx).state).toBe('completed')
    // and it is not counted as something we removed
    expect(applyResult(finalizeApply(tx)).removed).toBe(1)
    expect(applyResult(finalizeApply(tx)).alreadyGone).toBe(1)
  })

  it('locks Apply afterwards instead of offering an unwinnable retry', () => {
    let tx = {
      id: 'tx-1',
      state: 'applying',
      planned: [{ chromeId: '10', op: 'remove' }],
      completed: [{ chromeId: '10', op: 'remove' }],
      failed: [],
    }
    tx = finalizeApply(recordSatisfied(tx, satisfied))
    expect(canApply(tx).idempotent).toBe(true)
  })

  it('is not restorable, because we never deleted it', () => {
    const tx = recordSatisfied({ id: 't', planned: [], completed: [], failed: [] }, satisfied)
    expect(tx.completed).toHaveLength(0)
    expect(sortRestoreOps(tx.completed)).toHaveLength(0)
  })
})
