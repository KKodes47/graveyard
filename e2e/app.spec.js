import { expect, test } from '@playwright/test'
import { clearSession, confirmDanger, loadSample, remaining, resolved, startClean } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await clearSession(page)
})

test('home states the product and privacy promise', async ({ page }) => {
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await expect(page.getByText(/Nothing is uploaded/i)).toBeVisible()
  await expect(page.getByTestId('chrome-onboarding')).toBeVisible()
  await expect(page.getByTestId('desktop-apply-note')).toBeVisible()
  await expect(page.getByText('Drop your bookmarks file')).toBeVisible()
  await expect(page.getByText('Choose file', { exact: true })).toBeVisible()
  await expect(page.getByText(/No account, no server/i).first()).toBeVisible()
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' })).toBeVisible()
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Support' })).toBeVisible()
})

test('privacy page is a real policy, not the homepage', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page).toHaveURL(/\/privacy$/)
  await expect(page.getByTestId('privacy-page')).toBeVisible()
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toHaveCount(0)
  await expect(page.getByTestId('limited-use')).toContainText('your bookmarks never leave this browser')
  await expect(page.getByRole('heading', { name: 'Data collection' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Visit history (optional)' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dead-link requests (optional)' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Retention' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Deletion' })).toBeVisible()
  await expect(page.getByText(/chrome\.history\.getVisits/)).toBeVisible()
  await expect(page.getByText(/Allow dead-link checks/)).toBeVisible()
  await expect(page.getByText(/Clear this device/)).toBeVisible()
})

test('support page has a contact method', async ({ page }) => {
  await page.goto('/support')
  await expect(page).toHaveURL(/\/support$/)
  await expect(page.getByTestId('support-page')).toBeVisible()
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toHaveCount(0)
  const mail = page.getByTestId('support-email')
  await expect(mail).toBeVisible()
  await expect(mail).toHaveAttribute('href', 'https://github.com/KKodes47/graveyard/issues')
  await expect(page.getByTestId('support-version')).toHaveText(/^\d+\.\d+\.\d+$/)
  await expect(page.getByRole('heading', { name: 'Contact' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'privacy page' })).toHaveAttribute('href', '/privacy')
})

test('homepage privacy link reaches the policy', async ({ page }) => {
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await expect(page.getByTestId('privacy-page')).toBeVisible()
  await page.getByRole('contentinfo').getByRole('link', { name: 'Support' }).click()
  await expect(page).toHaveURL(/\/support$/)
  await expect(page.getByTestId('support-page')).toBeVisible()
})

test('sample import opens the pile with a real count', async ({ page }) => {
  await loadSample(page)
  await expect(page.getByTestId('total')).toHaveText('35')
  await expect(page.getByText(/links you saved/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Quick facts' })).toBeVisible()
  await expect(page.getByText('Duplicates', { exact: true })).toBeVisible()
  await expect(page.getByText('youtube.com', { exact: true })).toBeVisible()
})

test('uploading a bookmarks HTML file reaches the report', async ({ page }) => {
  await page.getByTestId('file-input').setInputFiles('public/sample-bookmarks.html')
  await page.waitForURL('**/report')
  await expect(page.getByTestId('total')).toHaveText('35')
})

test('uploading a CSV file parses rows', async ({ page }) => {
  await page.getByTestId('file-input').setInputFiles('e2e/fixtures/tiny.csv')
  await page.waitForURL('**/report')
  await expect(page.getByTestId('total')).toHaveText('3')
  await expect(page.getByText('medium.com', { exact: true })).toBeVisible()
})

test('pasting URLs adds them without exporting', async ({ page }) => {
  await page.getByText('Paste URLs or use the bookmarklet').click()
  await page.getByTestId('paste-urls').fill('https://example.com/one\nhttps://example.com/two')
  await page.getByRole('button', { name: 'Add to pile' }).click()
  await page.waitForURL(/\/(report|clean)/)
  if (page.url().includes('/report')) {
    await expect(page.getByTestId('total')).toHaveText('2')
    await page.getByRole('link', { name: /Clear \d+ bookmarks|Start deciding/ }).click()
  }
  await expect(page.getByTestId('item')).toBeVisible()
  await expect(page.getByText('example.com').first()).toBeVisible()
})

test('bookmarklet-style ?add= query saves the page', async ({ page }) => {
  await page.goto('/?add=https://dexie.org/&title=Dexie')
  await page.waitForURL('**/clean')
  await expect(page.getByTestId('item').locator('h2')).toHaveText('Dexie')
  await expect(page.getByTestId('remaining')).toHaveText('1')
})

test('extension sessionStorage import is picked up on load', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('graveyard-init-import')) return
    sessionStorage.setItem('graveyard-init-import', '1')
    sessionStorage.setItem(
      'graveyard-pending',
      JSON.stringify({
        source: 'graveyard-extension',
        type: 'import',
        items: [{ url: 'https://example.org/from-storage', title: 'From storage' }],
      }),
    )
  })
  await page.goto('/')
  await page.waitForURL('**/report')
  await expect(page.getByTestId('total')).toHaveText('1')
  await expect(page.getByText('example.org', { exact: true })).toBeVisible()
})

test('HTTP CSP forbids framing', async ({ page }) => {
  const res = await page.goto('/')
  const headers = res.headers()
  expect(headers['content-security-policy']).toMatch(/frame-ancestors 'none'/)
  expect(headers['x-frame-options'].toLowerCase()).toBe('deny')
})

test('ignores a bookmark import posted from another origin', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await page.evaluate(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://evil.example',
        source: window,
        data: {
          source: 'graveyard-extension',
          type: 'import',
          items: [{ url: 'https://evil.example/injected', title: 'Injected' }],
        },
      }),
    )
  })
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await expect(page).not.toHaveURL(/report/)
  await expect(page.getByText('Injected')).toHaveCount(0)
})

test('ignores a bookmark import posted by another window', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await page.evaluate(() => {
    const frame = document.createElement('iframe')
    document.body.appendChild(frame)
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        source: frame.contentWindow,
        data: {
          source: 'graveyard-extension',
          type: 'import',
          items: [{ url: 'https://evil.example/framed', title: 'Framed' }],
        },
      }),
    )
  })
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await expect(page).not.toHaveURL(/report/)
  await expect(page.getByText('Framed')).toHaveCount(0)
})

test('extension postMessage imports bookmarks', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await page.evaluate(() => {
    window.postMessage(
      {
        source: 'graveyard-extension',
        type: 'import',
        items: [
          { url: 'https://react.dev/', title: 'React', folder: 'Tools' },
          { url: 'https://vite.dev/', title: 'Vite', folder: 'Tools' },
        ],
      },
      '*',
    )
  })
  await page.waitForURL('**/report')
  await expect(page.getByTestId('total')).toHaveText('2')
  await expect(page.getByText('react.dev', { exact: true })).toBeVisible()
})

test('a file with no links shows an error and stays home', async ({ page }) => {
  await page.getByTestId('file-input').setInputFiles('e2e/fixtures/empty.txt')
  await expect(page.getByTestId('error')).toContainText('No links found')
  await expect(page).toHaveURL(/\/$/)
})

test('delete, later, and keep move the progress number', async ({ page }) => {
  await loadSample(page)
  await startClean(page)

  await expect(remaining(page)).toHaveText('35')
  await expect(resolved(page)).toHaveText('0')
  await expect(page.getByTestId('item')).toHaveCount(1)

  const firstTitle = await page.getByTestId('item').locator('h2').innerText()
  await page.getByRole('button', { name: /^Delete/ }).click()
  await expect(remaining(page)).toHaveText('34')
  await expect(resolved(page)).toHaveText('1')
  await expect(page.getByTestId('item').locator('h2')).not.toHaveText(firstTitle)

  await page.getByRole('button', { name: /^Later/ }).click()
  await page.getByRole('button', { name: /^Keep/ }).click()
  await expect(remaining(page)).toHaveText('32')
  await expect(resolved(page)).toHaveText('3')
})

test('undo restores the last decision', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  const title = await page.getByTestId('item').locator('h2').innerText()
  await page.getByRole('button', { name: /^Delete/ }).click()
  await expect(remaining(page)).toHaveText('34')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(remaining(page)).toHaveText('35')
  await expect(page.getByTestId('item').locator('h2')).toHaveText(title)
})

test('keyboard D deletes the current card', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  await page.locator('body').click()
  await page.keyboard.press('d')
  await expect(remaining(page)).toHaveText('34')
})

test('skip rotates a card out of the pile front', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  const title = await page.getByTestId('item').locator('h2').innerText()
  await page.getByRole('button', { name: /Skip/ }).click()
  await expect(remaining(page)).toHaveText('35')
  await expect(page.getByTestId('item').locator('h2')).not.toHaveText(title)
})

test('later list and kept list receive decided items', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  const title = page.getByTestId('item').locator('h2')
  const laterTitle = await title.innerText()
  await page.getByRole('button', { name: /^Later/ }).click()
  await expect(title).not.toHaveText(laterTitle)
  const keepTitle = await title.innerText()
  await page.getByRole('button', { name: /^Keep/ }).click()
  await expect(title).not.toHaveText(keepTitle)

  await page.getByRole('link', { name: /^Later/ }).click()
  await expect(page.getByRole('heading', { name: 'Later' })).toBeVisible()
  await expect(page.getByRole('link', { name: laterTitle })).toBeVisible()

  await page.getByRole('link', { name: /^Kept/ }).click()
  await expect(page.getByRole('heading', { name: 'Kept' })).toBeVisible()
  await expect(page.getByRole('link', { name: keepTitle })).toBeVisible()
})

test('refresh keeps the session', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  await page.getByRole('button', { name: /^Delete/ }).click()
  await expect(remaining(page)).toHaveText('34')
  await page.reload()
  await expect(page).toHaveURL(/\/clean/)
  await expect(remaining(page)).toHaveText('34')
})

test('done page exports keepers as HTML', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  await page.getByRole('button', { name: /^Keep/ }).click()
  await page.getByRole('link', { name: 'Finish for now' }).click()
  await expect(page.getByRole('heading', { name: /decided|Cleared/ })).toBeVisible()
  await expect(page.getByText(/Started with 35/)).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download what you kept' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('graveyard-survivors.html')
  const text = await (await download.path().then((p) => import('node:fs/promises').then((fs) => fs.readFile(p, 'utf8'))))
  expect(text).toContain('NETSCAPE-Bookmark-file-1')
  expect(text).toContain('HREF=')
})

test('progress JSON can be re-imported', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  await page.getByRole('button', { name: /^Delete/ }).click()
  await page.getByRole('link', { name: 'Finish for now' }).click()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save progress file' }).click(),
  ])
  const path = await download.path()

  await page.getByRole('button', { name: 'Clear this device' }).click()
  await confirmDanger(page, 'Clear this device')
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await expect(page.getByText('left to decide')).toHaveCount(0)

  await page.getByTestId('file-input').setInputFiles(path)
  await page.waitForURL('**/report')
  await expect(page.getByTestId('total')).toHaveText('35')
  await page.getByRole('link', { name: /Clear \d+ bookmarks|Start deciding/ }).click()
  await expect(remaining(page)).toHaveText('34')
})

test('start over wipes the pile', async ({ page }) => {
  await loadSample(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start over' }).click()
  await confirmDanger(page, 'Clear the pile')
  await expect(page.getByText('left to decide')).toHaveCount(0)
  await page.goto('/report')
  await expect(page).toHaveURL(/\/$/)
})

test('empty clean and done routes bounce home', async ({ page }) => {
  await page.goto('/clean')
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/done')
  await expect(page).toHaveURL(/\/$/)
})

test('open preview does not count as a decision', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  await page.locator('body').click()
  await page.keyboard.press('o')
  await expect(remaining(page)).toHaveText('35')
})

test('importing a second file asks merge or replace', async ({ page }) => {
  await loadSample(page)
  await page.goto('/')
  await page.getByText('Add more links').click()
  await page.getByTestId('file-input').setInputFiles('e2e/fixtures/tiny.csv')
  await expect(page.getByTestId('import-mode')).toBeVisible()
  await page.getByRole('button', { name: 'Merge new links' }).click()
  await page.waitForURL('**/report')
  await expect(page.getByTestId('total')).toHaveText('37')
})

test('duplicate groups can bulk-delete extras', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await page.evaluate(() => {
    window.postMessage(
      {
        source: 'graveyard-extension',
        type: 'import',
        items: [
          { url: 'https://example.com/same', title: 'One', addedAt: '2018-01-01T00:00:00.000Z', folder: 'Old' },
          { url: 'https://www.example.com/same', title: 'Two', addedAt: '2024-01-01T00:00:00.000Z', folder: 'New' },
          { url: 'https://other.example/x', title: 'Other' },
        ],
      },
      '*',
    )
  })
  await Promise.race([
    page.waitForURL('**/report'),
    page.getByTestId('import-mode').waitFor({ state: 'visible' }),
  ])
  if (await page.getByTestId('import-mode').isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Replace pile' }).click()
    await page.waitForURL('**/report')
  }
  await page.getByRole('link', { name: /duplicates/i }).click()
  await expect(page.getByTestId('dupe-group')).toHaveCount(1)
  await page.getByRole('button', { name: /Keep oldest copy/ }).click()
  await page.getByRole('link', { name: 'Finish' }).click()
  await expect(page.getByText(/Deleted 1/)).toBeVisible()
})

test('apply screen lists chrome deletions', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Clean the links you saved/ })).toBeVisible()
  await page.evaluate(() => {
    window.postMessage(
      {
        source: 'graveyard-extension',
        type: 'import',
        items: [
          { url: 'https://example.com/a', title: 'Alpha', chromeId: '111' },
          { url: 'https://example.com/b', title: 'Beta', chromeId: '222' },
        ],
      },
      '*',
    )
  })
  await Promise.race([
    page.waitForURL('**/report'),
    page.getByTestId('import-mode').waitFor({ state: 'visible' }),
  ])
  if (await page.getByTestId('import-mode').isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Replace pile' }).click()
    await page.waitForURL('**/report')
  }
  await startClean(page)
  await page.getByRole('button', { name: /^Delete/ }).click()
  await page.getByRole('link', { name: /^Apply/ }).click()
  await expect(page.getByTestId('apply-deletions')).toContainText('Alpha')
  await expect(page.getByRole('button', { name: 'Review and apply' })).toBeVisible()
})

test('clear-10 sitting pauses after ten deletes', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  for (let i = 0; i < 10; i += 1) {
    await page.getByRole('button', { name: /^Delete/ }).click()
    if (i < 9) await expect(remaining(page)).toHaveText(String(34 - i))
  }
  await expect(page.getByTestId('sitting-pause')).toBeVisible()
  await expect(remaining(page)).toHaveText('25')
})

test('sitting length of 5 pauses after five deletes', async ({ page }) => {
  await loadSample(page)
  await startClean(page)
  await page.getByTestId('sitting-length').getByRole('button', { name: '5', exact: true }).click()
  for (let i = 0; i < 5; i += 1) {
    await page.getByRole('button', { name: /^Delete/ }).click()
  }
  await expect(page.getByTestId('sitting-pause')).toBeVisible()
  await expect(page.getByTestId('sitting-pause')).toContainText('5 taken down')
})

test('search filters the pile', async ({ page }) => {
  await loadSample(page)
  await page.locator('nav').getByRole('link', { name: 'Search' }).click()
  await page.waitForURL('**/review')
  await page.getByTestId('search').fill('youtube')
  await expect(page.locator('.list-row').filter({ hasText: /youtube/i }).first()).toBeVisible()
})

test('digest page explains the health check', async ({ page }) => {
  await loadSample(page)
  await page.locator('nav').getByRole('link', { name: 'Health' }).click()
  await page.waitForURL('**/digest')
  await expect(page.getByRole('heading', { name: /Bookmark health check/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check never opened' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Scan for dead links' })).toBeVisible()
})

test('confirm dialog focuses, traps, and restores on escape', async ({ page }) => {
  await loadSample(page)
  await page.goto('/')
  const startOver = page.getByRole('button', { name: 'Start over' })
  await startOver.click()
  const dialog = page.getByTestId('confirm')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Clear the pile' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(startOver).toBeFocused()
})

test('share certificate is counts and years only', async ({ page }) => {
  await page.goto('/laid/1847/2009-2024')
  await expect(page.getByTestId('laid-card')).toContainText('1,847')
  await expect(page.getByTestId('laid-card')).toContainText('2009')
  await expect(page.getByTestId('laid-card')).not.toContainText('https://')
})

test('mobile viewport can import and delete', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'mobile project only')
  await loadSample(page)
  await startClean(page)
  const del = page.getByRole('button', { name: /^Delete/ })
  const box = await del.boundingBox()
  expect(box?.height).toBeGreaterThanOrEqual(40)
  await del.click()
  await expect(remaining(page)).toHaveText('34')
})
