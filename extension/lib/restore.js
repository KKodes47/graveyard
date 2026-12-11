export const FALLBACK_PARENT = '2'

export function parentLabel(id) {
  if (id === '1') return 'Bookmarks bar'
  if (id === '2') return 'Other bookmarks'
  return id ? String(id) : 'unknown folder'
}

export function sortRestoreOps(completed = []) {
  const folders = completed.filter((op) => op.op === 'removeTree')
  const bookmarks = completed.filter((op) => op.op === 'remove' && op.url)
  folders.sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0) || (a.index ?? 0) - (b.index ?? 0))
  bookmarks.sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0) || (a.index ?? 0) - (b.index ?? 0))
  return [...folders, ...bookmarks]
}

export function snapshotCreatePlan(tree) {
  const plan = []
  function walk(nodes, depth) {
    for (const node of nodes || []) {
      if (!node.id) continue
      const isRoot = node.id === '0' || !node.parentId
      if (!isRoot) {
        plan.push({
          chromeId: node.id,
          parentId: node.parentId,
          index: node.index ?? 0,
          title: node.title || '',
          url: node.url || null,
          dateAdded: node.dateAdded || null,
          depth,
          op: node.url ? 'remove' : 'removeTree',
        })
      }
      if (node.children?.length) walk(node.children, depth + 1)
    }
  }
  walk(tree, 0)
  plan.sort((a, b) => a.depth - b.depth || a.index - b.index)
  return plan
}

export async function parentExists(chromeBookmarks, id) {
  if (!id) return false
  try {
    await chromeBookmarks.get(String(id))
    return true
  } catch {
    return false
  }
}

export async function resolveParentId(chromeBookmarks, parentId, idMap) {
  const requested = parentId
  const mapped = idMap[parentId] || parentId
  if (await parentExists(chromeBookmarks, mapped)) {
    return { parentId: mapped, relocated: false, requested }
  }
  if (await parentExists(chromeBookmarks, FALLBACK_PARENT)) {
    return { parentId: FALLBACK_PARENT, relocated: true, requested }
  }
  if (await parentExists(chromeBookmarks, '1')) {
    return { parentId: '1', relocated: true, requested }
  }
  throw new Error(`No restore parent for ${parentId}`)
}

export async function nodeExists(chromeBookmarks, id) {
  return parentExists(chromeBookmarks, id)
}

export function alreadyRestoredOp(op) {
  return Boolean(op.restoredId)
}
