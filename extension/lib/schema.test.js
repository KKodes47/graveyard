import { describe, expect, it } from 'vitest'
import { MUTATION_LIMIT, nonceSeen, validateMessage } from './schema.js'

const base = {
  source: 'graveyard-app',
  requestId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  nonce: 'nonce-1234',
}

describe('validateMessage', () => {
  it('accepts ping', () => {
    expect(validateMessage({ ...base, type: 'ping' }).ok).toBe(true)
  })

  it('rejects unknown operations and extra fields', () => {
    expect(validateMessage({ ...base, type: 'wipe' }).ok).toBe(false)
    expect(validateMessage({ ...base, type: 'ping', extra: true }).error).toMatch(/Unexpected/)
  })

  it('accepts apply with chrome ids only', () => {
    const res = validateMessage({
      ...base,
      type: 'apply',
      transactionId: '2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
      deletions: [{ chromeId: '11' }],
      emptyFolders: [{ chromeId: '88' }],
    })
    expect(res.ok).toBe(true)
    expect(res.value.deletions).toEqual([{ chromeId: '11' }])
  })

  it('rejects malformed chrome ids and extra deletion fields', () => {
    expect(validateMessage({ ...base, type: 'apply', deletions: [{ chromeId: 'x' }] }).ok).toBe(false)
    expect(validateMessage({ ...base, type: 'apply', deletions: [{ chromeId: '1', url: 'https://x' }] }).ok).toBe(false)
  })

  it('accepts restore modes', () => {
    expect(validateMessage({ ...base, type: 'restore', mode: 'snapshot' }).ok).toBe(true)
    expect(validateMessage({ ...base, type: 'restore', mode: 'nope' }).ok).toBe(false)
  })

  it('accepts a health cancel', () => {
    expect(validateMessage({ ...base, type: 'healthCancel' }).ok).toBe(true)
  })

  it('accepts bounded http url lists for visits and health', () => {
    expect(
      validateMessage({ ...base, type: 'visits', urls: ['https://example.com/a'] }).ok,
    ).toBe(true)
    expect(validateMessage({ ...base, type: 'health', urls: ['javascript:alert(1)'] }).ok).toBe(false)
    expect(validateMessage({ ...base, type: 'health', urls: ['https://example.com/a'], extra: 1 }).ok).toBe(false)
  })
})

describe('mutation list bounds', () => {
  it('accepts a mass cleanup and rejects an absurd one', () => {
    const rows = (n) => Array.from({ length: n }, (_, i) => ({ chromeId: String(i + 10) }))
    expect(validateMessage({ ...base, type: 'apply', deletions: rows(MUTATION_LIMIT) }).ok).toBe(true)
    const over = validateMessage({ ...base, type: 'apply', deletions: rows(MUTATION_LIMIT + 1) })
    expect(over.ok).toBe(false)
    expect(over.error).toMatch(/At most/)
  })
})

describe('nonceSeen', () => {
  it('rejects replay', () => {
    const first = nonceSeen({}, 'abc-nonce', 1000)
    expect(first.ok).toBe(true)
    const second = nonceSeen(first.store, 'abc-nonce', 1001)
    expect(second.ok).toBe(false)
  })
})
