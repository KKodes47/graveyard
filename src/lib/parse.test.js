import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { itemIdForUrl, itemsFromRaw, parseBookmarkCsv, parseBookmarkFile, parseNetscapeHtml, parseUrlList } from './parse.js'

const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>Work</H3>
  <DL><p>
    <DT><A HREF="https://www.example.com/a" ADD_DATE="1609459200">Example A</A>
    <DT><A HREF="https://news.ycombinator.com/" ADD_DATE="1577836800">HN</A>
  </DL><p>
  <DT><A HREF="javascript:void(0)">Skip me</A>
</DL>`

describe('parseNetscapeHtml', () => {
  it('reads titles, urls, folders, and dates', () => {
    const items = parseNetscapeHtml(html)
    expect(items).toHaveLength(2)
    expect(items[0].title).toBe('Example A')
    expect(items[0].url).toBe('https://www.example.com/a')
    expect(items[0].folder).toBe('Work')
    expect(items[0].addedAt).toBe('2021-01-01T00:00:00.000Z')
  })
})

describe('parseBookmarkCsv', () => {
  it('reads a Pocket-like CSV', () => {
    const csv = `title,url,time_added,tags,status
Hello,https://example.org/hello,1609459200,tag1|tag2,unread
,https://example.org/bare,1609459200,,`
    const items = parseBookmarkCsv(csv)
    expect(items).toHaveLength(2)
    expect(items[0].title).toBe('Hello')
    expect(items[0].tags).toEqual(['tag1', 'tag2'])
    expect(items[0].addedAt).toBe('2021-01-01T00:00:00.000Z')
  })

  it('reads a Raindrop-like CSV', () => {
    const csv = `url,folder,title,note,tags,created
https://raindrop.io/,Tools,Raindrop,,bookmark,2020-01-01T00:00:00.000Z`
    const items = parseBookmarkCsv(csv)
    expect(items[0].folder).toBe('Tools')
    expect(items[0].title).toBe('Raindrop')
  })
})

describe('parseUrlList', () => {
  it('accepts markdown and bare urls', () => {
    const text = `[Docs](https://react.dev/)\nhttps://vite.dev/ leftover title`
    const items = parseUrlList(text)
    expect(items).toHaveLength(2)
    expect(items[0].title).toBe('Docs')
    expect(items[1].url).toBe('https://vite.dev/')
  })
})

describe('itemsFromRaw', () => {
  it('assigns order from a start index', () => {
    const { items } = itemsFromRaw(
      [
        { url: 'https://a.example/', title: 'A' },
        { url: 'javascript:void(0)', title: 'nope' },
      ],
      10,
    )
    expect(items).toHaveLength(1)
    expect(items[0].order).toBe(10)
  })

  it('keeps last-opened from Chrome without history', () => {
    const { items } = itemsFromRaw([
      { url: 'https://a.example/', title: 'A', chromeId: '7', lastVisitAt: '2026-01-01T00:00:00.000Z', neverOpened: false },
      { url: 'https://b.example/', title: 'B', chromeId: '8', neverOpened: true },
    ])
    expect(items[0].lastVisitAt).toBe('2026-01-01T00:00:00.000Z')
    expect(items[0].neverOpened).toBe(false)
    expect(items[1].neverOpened).toBe(true)
  })

  it('keeps chrome bookmark ids', () => {
    const { items } = itemsFromRaw([{ url: 'https://a.example/', title: 'A', chromeId: '42', chromeParentId: '1', chromeIndex: 0 }])
    expect(items[0].id).toBe('chrome-42')
    expect(items[0].chromeId).toBe('42')
    expect(items[0].chromeParentId).toBe('1')
    expect(items[0].chromeIndex).toBe(0)
  })

  it('gives file-dropped urls a stable id independent of import index', () => {
    const first = itemsFromRaw([{ url: 'https://example.com/a?utm_source=x', title: 'A' }]).items[0]
    const shifted = itemsFromRaw(
      [
        { url: 'https://other.example/new', title: 'New' },
        { url: 'https://www.example.com/a', title: 'A again' },
      ],
    ).items
    expect(first.id).toBe(itemIdForUrl('https://example.com/a'))
    expect(shifted[1].id).toBe(first.id)
    expect(shifted[0].id).not.toBe(first.id)
  })

  it('keeps repeated urls as separate items with stable per-copy ids', () => {
    const copies = itemsFromRaw([
      { url: 'https://example.com/', title: 'A' },
      { url: 'https://example.com/', title: 'B' },
    ]).items
    expect(copies).toHaveLength(2)
    expect(copies[0].id).toBe(itemIdForUrl('https://example.com/'))
    expect(copies[1].id).toBe(itemIdForUrl('https://example.com/', 1))
  })
})

describe('parseBookmarkFile', () => {
  it('throws when nothing is found', () => {
    expect(() => parseBookmarkFile('empty.txt', 'hello world')).toThrow(/No links found/)
  })

  it('returns a flat list with ids', () => {
    const { items, format } = parseBookmarkFile('bookmarks.html', html)
    expect(format).toBe('netscape-html')
    expect(items).toHaveLength(2)
    expect(items[0].status).toBe('inbox')
    expect(items[0].domain).toBe('example.com')
  })

  it('parses the bundled sample file', () => {
    const text = readFileSync('public/sample-bookmarks.html', 'utf8')
    const { items } = parseBookmarkFile('sample-bookmarks.html', text)
    expect(items.length).toBeGreaterThan(30)
    expect(items.every((it) => it.url.startsWith('http'))).toBe(true)
    expect(items.some((it) => it.folder === 'Read later')).toBe(true)
  })
})

describe('visit data is tri-state', () => {
  it('keeps unknown as null so the history lookup can still select it', () => {
    const { items } = itemsFromRaw([
      { url: 'https://a.example/', title: 'A', chromeId: '7', lastVisitAt: '2026-01-01T00:00:00.000Z' },
      { url: 'https://b.example/', title: 'B', chromeId: '8', neverOpened: true },
      { url: 'https://c.example/', title: 'C', chromeId: '9' },
      { url: 'https://d.example/', title: 'D' },
    ])
    expect(items[0].neverOpened).toBe(false)
    expect(items[1].neverOpened).toBe(true)
    // No verdict from Chrome and none from history yet.
    expect(items[2].neverOpened).toBe(null)
    // A file-dropped link has no visit data at all, so it is unknown too.
    expect(items[3].neverOpened).toBe(null)
  })

  it('leaves the undecided ones visible to the history lookup', () => {
    const { items } = itemsFromRaw([
      { url: 'https://a.example/', title: 'A', chromeId: '7', lastVisitAt: '2026-01-01T00:00:00.000Z' },
      { url: 'https://c.example/', title: 'C', chromeId: '9' },
    ])
    const missing = items.filter((it) => it.lastVisitAt == null && it.neverOpened == null)
    expect(missing.map((it) => it.chromeId)).toEqual(['9'])
  })
})
