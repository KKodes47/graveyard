function setStatus(text) {
  document.getElementById('status').textContent = text
}

function showConfirm(pending) {
  const box = document.getElementById('confirm-box')
  const idle = document.getElementById('idle')
  const body = document.getElementById('confirm-body')
  const button = document.getElementById('confirm')
  idle.hidden = true
  box.hidden = false
  const count = pending.summary?.count || 0
  if (pending.summary?.type === 'restore') {
    body.textContent =
      pending.summary.mode === 'snapshot'
        ? `Restore the verified snapshot (${count || 'full tree'}) into Chrome. Existing bookmarks stay.`
        : `Restore ${count} deleted bookmark${count === 1 ? '' : 's'} into Chrome. This will not run twice.`
    button.textContent = 'Confirm restore'
  } else {
    body.textContent = `Delete ${count} item${count === 1 ? '' : 's'} from Chrome. A live-tree backup is verified first. A page script cannot skip this step.`
    button.textContent = 'Confirm apply'
  }
}

function showIdle() {
  document.getElementById('confirm-box').hidden = true
  document.getElementById('idle').hidden = false
}

async function loadPending() {
  const { pendingMutation } = await chrome.storage.local.get('pendingMutation')
  if (pendingMutation) showConfirm(pendingMutation)
  else showIdle()
}

async function run(action, pendingText) {
  setStatus(pendingText)
  try {
    const res = await chrome.runtime.sendMessage({ action })
    if (!res?.ok) {
      setStatus(res?.error || 'Import failed.')
      return
    }
    setStatus(action === 'import' ? `Imported ${res.count} links. Check the Graveyard tab.` : 'Saved. Check the Graveyard tab.')
  } catch (err) {
    setStatus(err.message || 'Extension error. Reload the extension and the Graveyard tab.')
  }
}

document.getElementById('import').addEventListener('click', () => {
  run('import', 'Reading bookmarks…')
})

document.getElementById('save').addEventListener('click', () => {
  run('save', 'Saving this tab…')
})

document.getElementById('grant-history').addEventListener('click', async () => {
  setStatus('Asking Chrome…')
  try {
    const granted = await chrome.permissions.request({ permissions: ['history'] })
    setStatus(granted ? 'Visit history allowed. Return to Graveyard.' : 'Not granted.')
  } catch (err) {
    setStatus(err.message || 'Could not ask for history.')
  }
})

document.getElementById('grant-fetch').addEventListener('click', async () => {
  setStatus('Asking Chrome…')
  try {
    const granted = await chrome.permissions.request({ origins: ['http://*/*', 'https://*/*'] })
    setStatus(granted ? 'Link checks allowed. Return to Graveyard.' : 'Not granted.')
  } catch (err) {
    setStatus(err.message || 'Could not ask for link checks.')
  }
})

document.getElementById('confirm').addEventListener('click', async () => {
  setStatus('Working…')
  try {
    const res = await chrome.runtime.sendMessage({ action: 'confirmMutation' })
    if (!res?.ok) {
      setStatus(res?.error || 'Could not confirm.')
      await loadPending()
      return
    }
    showIdle()
    if (typeof res.restored === 'number') {
      const moved = res.relocated?.length || 0
      setStatus(
        `Restored ${res.restored}.${moved ? ` ${moved} landed in ${res.relocated[0].landedInLabel}.` : ''}`,
      )
    } else {
      setStatus(`Removed ${res.removed || 0} from Chrome.`)
    }
  } catch (err) {
    setStatus(err.message || 'Extension error.')
  }
})

document.getElementById('cancel').addEventListener('click', async () => {
  setStatus('Cancelling…')
  try {
    const res = await chrome.runtime.sendMessage({ action: 'cancelMutation' })
    if (!res?.ok) {
      setStatus(res?.error || 'Could not cancel.')
      return
    }
    showIdle()
    setStatus('Cancelled. Chrome was not changed.')
  } catch (err) {
    setStatus(err.message || 'Extension error.')
  }
})

loadPending()
