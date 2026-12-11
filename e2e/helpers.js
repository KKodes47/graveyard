export async function clearSession(page) {
  await page.goto('/')
  await page.evaluate(async () => {
    sessionStorage.clear()
    localStorage.removeItem('graveyard-sitting-length')
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase('graveyard')
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      req.onblocked = () => resolve()
    })
  })
  await page.reload()
  const welcome = page.getByRole('heading', { name: /Clean the links you saved/ })
  const back = page.getByRole('button', { name: 'Start over' })
  if (await back.isVisible().catch(() => false)) {
    await back.click()
    const confirm = page.getByTestId('confirm').getByRole('button', { name: 'Clear the pile' })
    if (await confirm.isVisible().catch(() => false)) await confirm.click()
  }
  await welcome.waitFor()
}

export async function loadSample(page) {
  await page.getByRole('button', { name: 'Try a 40-item sample' }).click()
  await page.waitForURL('**/report')
  await page.getByTestId('total').waitFor()
}

export async function startClean(page) {
  await page.getByRole('link', { name: /Clear \d+ bookmarks|Start deciding/ }).click()
  await page.waitForURL('**/clean')
  await page.getByTestId('item').first().waitFor()
}

export async function confirmDanger(page, label = 'Clear the pile') {
  await page.getByTestId('confirm').getByRole('button', { name: label }).click()
}

export function remaining(page) {
  return page.getByTestId('remaining')
}

export function resolved(page) {
  return page.getByTestId('resolved')
}
