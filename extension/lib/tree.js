export const SYSTEM_IDS = new Set(['0', '1', '2', '3'])

export function skipUrl(url) {
  return !url || /^(javascript:|data:|chrome:|chrome-extension:|about:|edge:|file:|devtools:)/i.test(url)
}

export function walkTree(nodes, visit, folder = '', depth = 0) {
  for (const node of nodes || []) {
    visit(node, folder, depth)
    if (node.children?.length) {
      const nextFolder = node.url ? folder : [folder, node.title].filter(Boolean).join('/')
      walkTree(node.children, visit, nextFolder, depth + 1)
    }
  }
}

export function countTreeNodes(tree) {
  let n = 0
  walkTree(tree, () => {
    n += 1
  })
  return n
}

export function isValidBackupTree(tree) {
  if (!Array.isArray(tree) || tree.length === 0) return false
  return countTreeNodes(tree) > 0
}

export function flatten(nodes, folder = '', out = []) {
  for (const node of nodes || []) {
    if (node.url && !skipUrl(node.url)) {
      out.push({
        url: node.url,
        title: node.title || '',
        addedAt: node.dateAdded ? new Date(node.dateAdded).toISOString() : null,
        // dateLastUsed is only set when a bookmark is opened through the
        // bookmarks UI — typing the URL or following a link never touches it.
        // So it can prove a bookmark WAS opened, and can never prove it wasn't.
        // Absent means unknown (null), not "never"; only chrome.history can
        // say never, and SessionContext asks it for exactly the null ones.
        lastVisitAt: node.dateLastUsed ? new Date(node.dateLastUsed).toISOString() : null,
        neverOpened: node.dateLastUsed ? false : null,
        folder: folder || null,
        chromeId: node.id,
        chromeParentId: node.parentId || null,
        chromeIndex: node.index ?? null,
      })
    }
    if (node.children?.length) {
      const nextFolder = node.url ? folder : [folder, node.title].filter(Boolean).join('/')
      flatten(node.children, nextFolder, out)
    }
  }
  return out
}

function countUrls(node) {
  if (node.url) return skipUrl(node.url) ? 0 : 1
  return (node.children || []).reduce((n, child) => n + countUrls(child), 0)
}

export function collectFolders(nodes, folder = '', out = []) {
  for (const node of nodes || []) {
    if (node.url || !node.children) continue
    const nextFolder = [folder, node.title].filter(Boolean).join('/')
    out.push({
      chromeId: node.id,
      title: node.title || '',
      folder: nextFolder,
      chromeParentId: node.parentId || null,
      chromeIndex: node.index ?? null,
      childCount: node.children.length,
      urlCount: countUrls(node),
      system: SYSTEM_IDS.has(String(node.id)) || !node.parentId,
      depth: nextFolder ? nextFolder.split('/').length : 0,
    })
    collectFolders(node.children, nextFolder, out)
  }
  return out
}

export const BACKUP_LIMIT = 5

// The baseline is the earliest verified tree we ever captured: the deepest
// safety net, deliberately never overwritten by a later apply. Per-apply
// snapshots live in the pushBackupRecord ring instead.
export function shouldReplaceBaseline(existing, incomingTree) {
  if (!isValidBackupTree(incomingTree)) return false
  if (!existing) return true
  if (!isValidBackupTree(existing.tree)) return true
  return false
}

export function pushBackupRecord(list, record) {
  if (!record || !isValidBackupTree(record.tree)) return list || []
  const existing = list || []
  return [...existing.filter((item) => item.id !== record.id), record].slice(-BACKUP_LIMIT)
}

export function fingerprintTree(tree) {
  const ids = []
  walkTree(tree, (node) => {
    if (node.id) ids.push(String(node.id))
  })
  return { count: ids.length, ids: ids.slice(0, 8).concat(ids.slice(-8)) }
}

export function verifyStoredBackup(stored, expected) {
  if (!stored || stored.id !== expected.id) return false
  if (stored.treeCount !== expected.treeCount) return false
  if (!isValidBackupTree(stored.tree)) return false
  if (!Array.isArray(stored.planned) || stored.planned.length !== expected.planned.length) return false
  return true
}
