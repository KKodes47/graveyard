import { describe, expect, it } from 'vitest'
import { normalizeUrl } from './url.js'

describe('normalizeUrl tracking params', () => {
  it('strips utm, click ids, and ref_src', () => {
    expect(
      normalizeUrl('https://example.com/a?utm_source=x&fbclid=1&gclid=2&mc_cid=3&ref_src=tw'),
    ).toBe('https://example.com/a')
  })

  it('keeps ref because it is load-bearing on some hosts', () => {
    expect(normalizeUrl('https://example.com/a?ref=product-a&utm_source=x')).toBe(
      'https://example.com/a?ref=product-a',
    )
    expect(normalizeUrl('https://example.com/a?ref=product-a')).not.toBe(
      normalizeUrl('https://example.com/a?ref=product-b'),
    )
  })
})
