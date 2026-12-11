import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SITTING, loadSittingLength, saveSittingLength, SITTING_KEY, SITTING_OPTIONS } from './settings.js'

describe('sitting length setting', () => {
  afterEach(() => {
    localStorage.removeItem(SITTING_KEY)
  })

  it('defaults to 10 and only accepts 5, 10, or 25', () => {
    expect(loadSittingLength()).toBe(DEFAULT_SITTING)
    expect(saveSittingLength(5)).toBe(5)
    expect(loadSittingLength()).toBe(5)
    expect(saveSittingLength(99)).toBe(DEFAULT_SITTING)
    expect(SITTING_OPTIONS).toEqual([5, 10, 25])
  })
})
