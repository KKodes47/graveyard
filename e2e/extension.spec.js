import { expect, test, chromium } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const EXT = path.resolve('extension')

async function launchExtension() {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'graveyard-ext-'))
  const context = await chromium.launchPersistentContext(userData, {
    headless: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  })
  let sw = context.serviceWorkers()[0]
  if (!sw) {
    try {
      sw = await context.waitForEvent('serviceworker', { timeout: 20_000 })
    } catch {
      await context.close()
      fs.rmSync(userData, { recursive: true, force: true })
      return { context: null, sw: null, userData }
    }
  }
  return { context, sw, userData }
}

async function seedTree(sw) {
  return sw.evaluate(async () => {
    const bar = '1'
    const work = await chrome.bookmarks.create({ parentId: bar, title: 'Work' })
    const tools = await chrome.bookmarks.create({ parentId: work.id, title: 'Tools' })
    const a = await chrome.bookmarks.create({ parentId: tools.id, title: 'Alpha', url: 'https://alpha.example/' })
    const dup1 = await chrome.bookmarks.create({ parentId: work.id, title: 'Dup old', url: 'https://dup.example/' })
    const dup2 = await chrome.bookmarks.create({ parentId: bar, title: 'Dup new', url: 'https://dup.example/' })
    const empty = await chrome.bookmarks.create({ parentId: work.id, title: 'Empty' })
    const keep = await chrome.bookmarks.create({ parentId: bar, title: 'Keep me', url: 'https://keep.example/' })
    const open = await chrome.bookmarks.create({ parentId: bar, title: 'Open me', url: 'https://open.example/' })
    return {
      workId: work.id,
      toolsId: tools.id,
      aId: a.id,
      dup1Id: dup1.id,
      dup2Id: dup2.id,
      emptyId: empty.id,
      keepId: keep.id,
      openId: open.id,
    }
  })
}

async function liveIds(sw) {
  return sw.evaluate(async () => {
    const tree = await chrome.bookmarks.getTree()
    const ids = []
    function walk(nodes) {
      for (const node of nodes || []) {
        if (node.id) ids.push(node.id)
        if (node.children) walk(node.children)
      }
    }
    walk(tree)
    return ids
  })
}

async function ask(page, payload, timeout = 20000) {
  return page.evaluate(async ({ payload, timeout }) => {
    return new Promise((resolve, reject) => {
      const requestId = crypto.randomUUID()
      const nonce = crypto.randomUUID()
      const timer = setTimeout(() => reject(new Error('timeout')), timeout)
      function onMsg(event) {
        const data = event.data
        if (!data || data.type !== 'result' || data.requestId !== requestId) return
        if (data.awaitingConfirm) return
        window.removeEventListener('message', onMsg)
        clearTimeout(timer)
        resolve(data)
      }
      window.addEventListener('message', onMsg)
      window.postMessage({ source: 'graveyard-app', requestId, nonce, ...payload }, window.location.origin)
    })
  }, { payload, timeout })
}

async function waitForPending(sw) {
  await expect
    .poll(async () => {
      return sw.evaluate(async () => {
        const { pendingMutation } = await chrome.storage.local.get('pendingMutation')
        return Boolean(pendingMutation)
      })
    })
    .toBe(true)
}

async function confirmPopup(context, sw) {
  const extId = new URL(sw.url()).hostname
  const popup = await context.newPage()
  try {
    await popup.goto(`chrome-extension://${extId}/popup.html`)
    await popup.getByRole('button', { name: /^Confirm/ }).click()
    await expect(popup.locator('#status')).not.toHaveText('Working…', { timeout: 120_000 })
  } finally {
    await popup.close()
  }
}

async function askConfirmed(page, context, sw, payload, timeout = 20000) {
  const pending = ask(page, payload, timeout)
  await waitForPending(sw)
  await confirmPopup(context, sw)
  return pending
}

test.describe.serial('chrome write-back safety', () => {
  let context
  let sw
  let userData
  let page
  let ids

  test.beforeAll(async () => {
    const launched = await launchExtension()
    context = launched.context
    sw = launched.sw
    userData = launched.userData
    if (!sw) {
      if (context) await context.close()
      if (userData) fs.rmSync(userData, { recursive: true, force: true })
      throw new Error('Chromium did not load the unpacked Graveyard extension. Failing the suite instead of skipping.')
    }
    page = await context.newPage()
    await page.goto('http://127.0.0.1:5173/')
  })

  test.afterAll(async () => {
    if (context) await context.close()
    if (userData) fs.rmSync(userData, { recursive: true, force: true })
  })

  test('loads the unpacked extension', async () => {

    await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-graveyard-ext', '1')
    ids = await seedTree(sw)
  })

  test('applies nested deletes only after a verified backup', async () => {

    const ping = await ask(page, { type: 'ping' }, 8000)
    expect(ping.ok).toBe(true)
    const txId = await page.evaluate(() => crypto.randomUUID())
    const queued = ask(page, {
      type: 'apply',
      transactionId: txId,
      deletions: [{ chromeId: ids.aId }, { chromeId: '99999999' }],
      emptyFolders: [{ chromeId: ids.emptyId }],
    })
    await waitForPending(sw)
    expect(await liveIds(sw)).toContain(ids.aId)
    await confirmPopup(context, sw)
    const res = await queued
    expect(res.ok).toBe(true)
    expect(res.removed).toBeGreaterThanOrEqual(1)
    // An id that is not in Chrome is already in the state we wanted, so it
    // counts as satisfied rather than failed. Reporting it as a failure used
    // to pin the transaction in 'partial' with a retry that could never win.
    expect(res.alreadyGone).toBe(1)
    expect(res.failed?.length ?? 0).toBe(0)
    expect(res.state).toBe('completed')
    const live = await liveIds(sw)
    expect(live).not.toContain(ids.aId)
    expect(live).toContain(ids.keepId)
    expect(res.backup.treeCount).toBeGreaterThan(0)
    // It must stay out of completed: that drives the removed count, the change
    // log, and the restore set, and we never deleted it.
    expect(res.backup.completed.some((op) => op.chromeId === ids.aId)).toBe(true)
    expect(res.backup.completed.some((op) => op.chromeId === '99999999')).toBe(false)
    expect(res.backup.satisfied.some((op) => op.chromeId === '99999999')).toBe(true)
  })

  test('applying twice does not delete more bookmarks', async () => {

    const firstTx = (await sw.evaluate(async () => (await chrome.storage.local.get('graveyardTx')).graveyardTx)).id
    const before = await liveIds(sw)
    const res = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: firstTx,
      deletions: [{ chromeId: ids.aId }],
      emptyFolders: [],
    })
    expect(res.idempotent || res.removed >= 1).toBe(true)
    const after = await liveIds(sw)
    expect(after.filter((id) => before.includes(id)).length).toBe(after.length)
  })

  test('restore then restore again does not duplicate', async () => {

    const tx = await sw.evaluate(async () => (await chrome.storage.local.get('graveyardTx')).graveyardTx)
    const before = (await liveIds(sw)).length
    const first = await askConfirmed(page, context, sw, { type: 'restore', transactionId: tx.id, mode: 'operations' })
    expect(first.ok).toBe(true)
    const mid = (await liveIds(sw)).length
    const second = await askConfirmed(page, context, sw, { type: 'restore', transactionId: tx.id, mode: 'operations' })
    expect(second.idempotent || second.restored === 0).toBe(true)
    const after = (await liveIds(sw)).length
    expect(after).toBe(mid)
    expect(mid).toBeGreaterThanOrEqual(before)
  })

  test('missing parent folder restores into a fallback folder', async () => {

    const created = await sw.evaluate(async () => {
      const folder = await chrome.bookmarks.create({ parentId: '1', title: 'TempParent' })
      const child = await chrome.bookmarks.create({ parentId: folder.id, title: 'Orphan', url: 'https://orphan.example/' })
      return { folderId: folder.id, childId: child.id }
    })
    const txId = await page.evaluate(() => crypto.randomUUID())
    await askConfirmed(page, context, sw, { type: 'apply', transactionId: txId, deletions: [{ chromeId: created.childId }], emptyFolders: [] })
    await sw.evaluate(async (folderId) => {
      try {
        await chrome.bookmarks.removeTree(folderId)
      } catch {
        /* already gone */
      }
    }, created.folderId)
    const res = await askConfirmed(page, context, sw, { type: 'restore', transactionId: txId, mode: 'operations' })
    expect(res.ok).toBe(true)
    expect(res.relocated?.length).toBeGreaterThan(0)
    expect(res.relocated[0].landedInLabel).toMatch(/Other bookmarks|Bookmarks bar/)
    const urls = await sw.evaluate(async () => {
      const tree = await chrome.bookmarks.getTree()
      const out = []
      function walk(nodes) {
        for (const node of nodes || []) {
          if (node.url) out.push(node.url)
          if (node.children) walk(node.children)
        }
      }
      walk(tree)
      return out
    })
    expect(urls).toContain('https://orphan.example/')
  })

  test('1000+ bookmarks apply remaining count matches live tree', async () => {

    test.setTimeout(300_000)
    const created = await sw.evaluate(async () => {
      const folder = await chrome.bookmarks.create({ parentId: '2', title: 'Bulk' })
      const ids = []
      for (let start = 0; start < 1000; start += 25) {
        const batch = []
        for (let i = start; i < start + 25; i += 1) {
          batch.push(
            chrome.bookmarks.create({
              parentId: folder.id,
              title: `Bulk ${i}`,
              url: `https://bulk.example/${i}`,
            }),
          )
        }
        const nodes = await Promise.all(batch)
        ids.push(...nodes.map((node) => node.id))
      }
      return ids
    })
    expect(created.length).toBe(1000)
    const txId = await page.evaluate(() => crypto.randomUUID())
    const res = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: txId,
      deletions: created.map((chromeId) => ({ chromeId })),
      emptyFolders: [],
    }, 120000)
    expect(res.removed).toBe(1000)
    expect(res.state).toBe('completed')
    const live = await liveIds(sw)
    for (const id of created) expect(live).not.toContain(id)
  })

  test('resume after interrupted apply only retries remaining ops', async () => {

    const nodes = await sw.evaluate(async () => {
      const a = await chrome.bookmarks.create({ parentId: '1', title: 'Resume A', url: 'https://resume-a.example/' })
      const b = await chrome.bookmarks.create({ parentId: '1', title: 'Resume B', url: 'https://resume-b.example/' })
      return { a: a.id, b: b.id }
    })
    const tree = await sw.evaluate(async () => chrome.bookmarks.getTree())
    await sw.evaluate(async ({ nodes, tree }) => {
      const tx = {
        id: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
        type: 'apply',
        state: 'applying',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        tree,
        treeCount: 8,
        planned: [
          { op: 'remove', chromeId: nodes.a, parentId: '1', title: 'Resume A', url: 'https://resume-a.example/' },
          { op: 'remove', chromeId: nodes.b, parentId: '1', title: 'Resume B', url: 'https://resume-b.example/' },
        ],
        completed: [
          { op: 'remove', chromeId: nodes.a, parentId: '1', title: 'Resume A', url: 'https://resume-a.example/', at: new Date().toISOString(), journalSeq: 0 },
        ],
        failed: [],
        idMap: {},
      }
      await chrome.bookmarks.remove(nodes.a)
      await chrome.storage.local.set({ graveyardTx: tx, graveyardTxById: { [tx.id]: tx } })
    }, { nodes, tree })
    const res = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
      deletions: [{ chromeId: nodes.a }, { chromeId: nodes.b }],
      emptyFolders: [],
    })
    expect(res.removed).toBe(2)
    const live = await liveIds(sw)
    expect(live).not.toContain(nodes.a)
    expect(live).not.toContain(nodes.b)
  })

  test('second cleanup batch uses a new transaction', async () => {
    const nodes = await sw.evaluate(async () => {
      const a = await chrome.bookmarks.create({ parentId: '1', title: 'Batch A', url: 'https://batch-a.example/' })
      const b = await chrome.bookmarks.create({ parentId: '1', title: 'Batch B', url: 'https://batch-b.example/' })
      return { a: a.id, b: b.id }
    })
    const tx1 = await page.evaluate(() => crypto.randomUUID())
    const first = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: tx1,
      deletions: [{ chromeId: nodes.a }],
      emptyFolders: [],
    })
    expect(first.state).toBe('completed')
    expect(first.transactionId).toBe(tx1)
    const tx2 = await page.evaluate(() => crypto.randomUUID())
    const second = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: tx2,
      deletions: [{ chromeId: nodes.b }],
      emptyFolders: [],
    })
    expect(second.state).toBe('completed')
    expect(second.transactionId).toBe(tx2)
    expect(second.transactionId).not.toBe(tx1)
    const live = await liveIds(sw)
    expect(live).not.toContain(nodes.a)
    expect(live).not.toContain(nodes.b)
  })

  test('reload after confirm recovers the completed transaction', async () => {
    const node = await sw.evaluate(async () => {
      const created = await chrome.bookmarks.create({
        parentId: '1',
        title: 'Reload recover',
        url: 'https://reload-recover.example/',
      })
      return created.id
    })
    const txId = await page.evaluate(() => crypto.randomUUID())
    const queued = ask(page, {
      type: 'apply',
      transactionId: txId,
      deletions: [{ chromeId: node }],
      emptyFolders: [],
    })
    await waitForPending(sw)
    await confirmPopup(context, sw)
    await expect
      .poll(async () => {
        const live = await liveIds(sw)
        return live.includes(node)
      })
      .toBe(false)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-graveyard-ext', '1')
    const ping = await ask(page, { type: 'ping' }, 8000)
    expect(ping.transaction?.id).toBe(txId)
    expect(ping.transaction?.state).toBe('completed')
    expect(await liveIds(sw)).not.toContain(node)
    queued.catch(() => {})
  })

  async function importAndDelete(item) {
    await page.evaluate((row) => {
      window.postMessage(
        {
          source: 'graveyard-extension',
          type: 'import',
          items: [{ url: row.url, title: row.title, chromeId: row.id }],
        },
        window.location.origin,
      )
    }, item)
    const merge = page.getByTestId('import-mode').getByRole('button', { name: 'Merge new links' })
    try {
      await merge.waitFor({ timeout: 2500 })
      await merge.click()
    } catch {
      /* first import lands on report */
    }
    await page.waitForURL('**/report')
    await page.getByRole('link', { name: /Clear \d+ bookmarks|Start deciding/ }).click()
    await page.waitForURL('**/clean')
    await page.getByRole('button', { name: /^Delete/ }).click()
    await page.getByRole('link', { name: /Apply/ }).click()
    await page.waitForURL('**/apply')
  }

  test('reload after confirm recovers the completed apply in the app', async () => {
    const node = await sw.evaluate(async () => {
      const created = await chrome.bookmarks.create({
        parentId: '1',
        title: 'UI reload after',
        url: 'https://ui-reload-after.example/',
      })
      return { id: created.id, title: created.title, url: created.url }
    })
    await importAndDelete(node)
    await page.getByRole('button', { name: 'Review and apply' }).click()
    await expect(page.getByTestId('awaiting-confirm')).toBeVisible()
    await confirmPopup(context, sw)
    await expect(page.getByTestId('apply-result')).toContainText(/Removed/)
    await expect(page.getByTestId('awaiting-confirm')).toHaveCount(0)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-graveyard-ext', '1')
    await expect(page.getByTestId('tx-state')).toContainText('completed')
    await expect(page.getByTestId('apply-result')).toContainText(/Removed/)
    await expect(page.getByTestId('awaiting-confirm')).toHaveCount(0)
    expect(await liveIds(sw)).not.toContain(node.id)
  })

  test('reload before confirm keeps the banner, then popup confirm updates the session', async () => {
    const node = await sw.evaluate(async () => {
      const created = await chrome.bookmarks.create({
        parentId: '1',
        title: 'UI reload before',
        url: 'https://ui-reload-before.example/',
      })
      return { id: created.id, title: created.title, url: created.url }
    })
    await importAndDelete(node)
    await page.getByRole('button', { name: 'Review and apply' }).click()
    await waitForPending(sw)
    await expect(page.getByTestId('awaiting-confirm')).toBeVisible()
    expect(await liveIds(sw)).toContain(node.id)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-graveyard-ext', '1')
    await expect(page.getByTestId('awaiting-confirm')).toBeVisible()
    expect(await liveIds(sw)).toContain(node.id)
    await confirmPopup(context, sw)
    await expect(page.getByTestId('apply-result')).toContainText(/Removed/)
    await expect(page.getByTestId('awaiting-confirm')).toHaveCount(0)
    expect(await liveIds(sw)).not.toContain(node.id)
  })

  // A partial transaction shows "Retry failed", but the app sends the whole
  // current delete list. Deletes decided between the two attempts used to be
  // dropped on the floor: the retry reported success and left them in Chrome.
  test('a retry also applies deletes decided since the first attempt', async () => {
    const created = await sw.evaluate(async () => {
      const folder = await chrome.bookmarks.create({ parentId: '1', title: 'StillFull' })
      const child = await chrome.bookmarks.create({
        parentId: folder.id,
        title: 'Child',
        url: 'https://still-full-child.example/',
      })
      const later = await chrome.bookmarks.create({
        parentId: '1',
        title: 'Decided later',
        url: 'https://decided-later.example/',
      })
      return { folderId: folder.id, childId: child.id, laterId: later.id }
    })
    const txId = await page.evaluate(() => crypto.randomUUID())
    const first = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: txId,
      deletions: [{ chromeId: created.folderId }],
      emptyFolders: [],
    })
    expect(first.state).toBe('partial')
    expect(first.failed.some((row) => row.chromeId === created.folderId)).toBe(true)

    await sw.evaluate(async (childId) => chrome.bookmarks.remove(childId), created.childId)

    const second = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: txId,
      retryFailed: true,
      deletions: [{ chromeId: created.folderId }, { chromeId: created.laterId }],
      emptyFolders: [],
    })
    expect(second.state).toBe('completed')
    expect(second.transactionId).toBe(txId)
    const live = await liveIds(sw)
    expect(live).not.toContain(created.folderId)
    expect(live).not.toContain(created.laterId)
  })

  test('retries a failed folder delete after it is emptied', async () => {
    const created = await sw.evaluate(async () => {
      const folder = await chrome.bookmarks.create({ parentId: '1', title: 'BlockedFolder' })
      const child = await chrome.bookmarks.create({
        parentId: folder.id,
        title: 'Child',
        url: 'https://blocked-child.example/',
      })
      return { folderId: folder.id, childId: child.id }
    })
    const txId = await page.evaluate(() => crypto.randomUUID())
    const first = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: txId,
      deletions: [{ chromeId: created.folderId }],
      emptyFolders: [],
    })
    expect(first.state).toBe('partial')
    expect(first.failed.some((row) => row.chromeId === created.folderId)).toBe(true)
    await sw.evaluate(async (childId) => chrome.bookmarks.remove(childId), created.childId)
    const second = await askConfirmed(page, context, sw, {
      type: 'apply',
      transactionId: txId,
      retryFailed: true,
      deletions: [{ chromeId: created.folderId }],
      emptyFolders: [],
    })
    expect(second.state).toBe('completed')
    expect(await liveIds(sw)).not.toContain(created.folderId)
  })
})
