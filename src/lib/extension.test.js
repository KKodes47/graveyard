import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { askExtension, CONFIRM_WAIT_MS, EXT_SOURCE, isTrustedPageMessage, pingExtension } from './extension.js'

// jsdom leaves event.origin empty for same-window postMessage, so the reply
// side dispatches a MessageEvent carrying a real origin rather than making
// askExtension's origin check any looser than it is in a browser.
function reply(requestId, payload, { origin = window.location.origin, source = window } = {}) {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin,
      source,
      data: { source: EXT_SOURCE, type: 'result', requestId, ...payload },
    }),
  )
}

// Stands in for the content script: catches the page's outgoing request and
// hands the test its requestId.
function fakeExtension(onRequest) {
  const seen = []
  function listen(event) {
    const data = event.data
    if (!data || data.source !== 'graveyard-app') return
    seen.push(data.requestId)
    onRequest?.(data.requestId, data, seen.length)
  }
  window.addEventListener('message', listen)
  return {
    get requestId() {
      return seen[seen.length - 1]
    },
    get count() {
      return seen.length
    },
    stop: () => window.removeEventListener('message', listen),
  }
}

describe('isTrustedPageMessage', () => {
  it('accepts this window on this origin', () => {
    expect(
      isTrustedPageMessage({ origin: window.location.origin, source: window }),
    ).toBe(true)
  })

  it('rejects another origin even when source is this window', () => {
    expect(
      isTrustedPageMessage({ origin: 'https://evil.example', source: window }),
    ).toBe(false)
  })

  it('rejects another window even when origin matches', () => {
    expect(
      isTrustedPageMessage({ origin: window.location.origin, source: null }),
    ).toBe(false)
  })
})

describe('askExtension', () => {
  let ext

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    ext?.stop()
    ext = null
    vi.useRealTimers()
  })

  it('resolves on a plain result', async () => {
    ext = fakeExtension((id) => reply(id, { ok: true, removed: 3 }))
    await expect(askExtension({ type: 'apply' })).resolves.toMatchObject({ removed: 3 })
  })

  it('ignores a result from another origin', async () => {
    ext = fakeExtension((id) => reply(id, { ok: true, removed: 3 }, { origin: 'https://evil.example' }))
    await expect(askExtension({ type: 'apply' }, 50)).rejects.toThrow(/did not answer/)
  })

  it('ignores a result posted by another window', async () => {
    ext = fakeExtension((id) => reply(id, { ok: true, removed: 3 }, { source: null }))
    await expect(askExtension({ type: 'apply' }, 50)).rejects.toThrow(/did not answer/)
  })

  it('does not settle on the awaitingConfirm ack, and reports it', async () => {
    const onAwaitingConfirm = vi.fn()
    ext = fakeExtension((id) => reply(id, { ok: true, awaitingConfirm: true, count: 2 }))
    const pending = askExtension({ type: 'apply' }, 8000, { onAwaitingConfirm })
    const settled = vi.fn()
    pending.then(settled, settled)

    // Far past the 8s request timeout: the ack must have replaced it.
    await vi.advanceTimersByTimeAsync(60_000)
    expect(onAwaitingConfirm).toHaveBeenCalledTimes(1)
    expect(settled).not.toHaveBeenCalled()

    reply(ext.requestId, { ok: true, removed: 2 })
    await expect(pending).resolves.toMatchObject({ removed: 2 })
  })

  it('waits past the extension TTL before giving up on an unconfirmed request', async () => {
    ext = fakeExtension((id) => reply(id, { ok: true, awaitingConfirm: true, count: 1 }))
    const message = askExtension({ type: 'apply' }).catch((err) => err.message)
    const settled = vi.fn()
    message.then(settled)

    await vi.advanceTimersByTimeAsync(CONFIRM_WAIT_MS - 1000)
    expect(settled).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(2000)
    await expect(message).resolves.toMatch(/expired before it was confirmed/)
  })

  it('reports a missing extension differently from an unconfirmed one', async () => {
    await expect(askExtension({ type: 'ping' }, 50)).rejects.toThrow(/did not answer/)
  })

  it('surfaces a popup cancellation as the error', async () => {
    ext = fakeExtension((id) => {
      reply(id, { ok: true, awaitingConfirm: true, count: 1 })
      reply(id, { ok: false, error: 'Cancelled in the extension popup.' })
    })
    await expect(askExtension({ type: 'apply' })).rejects.toThrow(/Cancelled in the extension popup/)
  })
})

describe('pingExtension', () => {
  let ext

  // Fake timers drive the attempt-1 expiry, but jsdom delivers postMessage on a
  // real task. Advance in slices so each posted request gets a turn to be seen
  // and answered before the next timeout fires.
  async function settle(ms) {
    for (let elapsed = 0; elapsed < ms; elapsed += 250) {
      await vi.advanceTimersByTimeAsync(250)
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    ext?.stop()
    ext = null
    delete document.documentElement.dataset.graveyardExt
    vi.useRealTimers()
  })

  it('gives up after one request when nothing stamped the page', async () => {
    ext = fakeExtension()
    const pending = pingExtension()
    await settle(12_000)
    await expect(pending).resolves.toBeNull()
    expect(ext.count).toBe(1)
  })

  // A cold MV3 worker misses the first short ping. The content script has
  // already stamped the page, so the extension is installed and worth a second,
  // longer attempt rather than being written off as absent.
  it('retries once on a stamped page and resolves when the worker wakes', async () => {
    document.documentElement.dataset.graveyardExt = '1'
    ext = fakeExtension((id, _data, count) => {
      if (count > 1) reply(id, { ok: true, permissions: { history: true, fetch: false } })
    })
    const pending = pingExtension()
    await settle(12_000)
    await expect(pending).resolves.toMatchObject({ ok: true, permissions: { history: true } })
    expect(ext.count).toBe(2)
  })

  it('still resolves null when a stamped page never answers', async () => {
    document.documentElement.dataset.graveyardExt = '1'
    ext = fakeExtension()
    const pending = pingExtension()
    await settle(12_000)
    await expect(pending).resolves.toBeNull()
    expect(ext.count).toBe(2)
  })
})
