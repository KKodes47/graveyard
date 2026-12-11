import { describe, expect, it } from 'vitest'
import { FALLBACK_PARENT, parentLabel, resolveParentId } from './restore.js'

function fakeBookmarks(ids) {
  const set = new Set(ids)
  return {
    async get(id) {
      if (!set.has(String(id))) throw new Error('missing')
      return [{ id: String(id) }]
    },
  }
}

describe('resolveParentId', () => {
  it('uses the mapped parent when it still exists', async () => {
    const res = await resolveParentId(fakeBookmarks(['10', '2', '1']), '10', { 10: '10' })
    expect(res).toEqual({ parentId: '10', relocated: false, requested: '10' })
  })

  it('falls back to Other bookmarks and marks the landing as relocated', async () => {
    const res = await resolveParentId(fakeBookmarks(['2', '1']), '99', {})
    expect(res.parentId).toBe(FALLBACK_PARENT)
    expect(res.relocated).toBe(true)
    expect(res.requested).toBe('99')
    expect(parentLabel(res.parentId)).toBe('Other bookmarks')
  })
})
