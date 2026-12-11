import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ALLOWED_ORIGINS, contentScriptMatches, originsFromMatches } from './origins.js'

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
const manifest = JSON.parse(read('../manifest.json'))

// The origin list has to agree in manifest.json and origins.js: the manifest
// decides what Chrome will inject and connect to, origins.js decides what the
// service worker will answer. Silent disagreement is either a dead extension or
// a worker answering an origin Chrome never vetted.
describe('manifest origins', () => {
  it('matches the allowed origins in content script matches', () => {
    const matches = manifest.content_scripts.flatMap((entry) => entry.matches)
    expect(matches).toEqual(contentScriptMatches())
    expect(originsFromMatches(matches)).toEqual(ALLOWED_ORIGINS)
  })

  it('matches the allowed origins in host permissions', () => {
    expect(originsFromMatches(manifest.host_permissions)).toEqual(ALLOWED_ORIGINS)
  })

  it('keeps the wide host access optional, never granted at install', () => {
    expect(manifest.optional_host_permissions).toEqual(['http://*/*', 'https://*/*'])
    expect(manifest.permissions).not.toContain('history')
    expect(manifest.permissions).not.toContain('tabs')
    expect(manifest.optional_permissions).toContain('history')
  })
})

// Both READMEs tell the reader to confirm this exact version on the
// chrome://extensions card after reloading. That instruction is only useful
// while the number is the one the manifest actually ships.
describe('documented extension version', () => {
  it.each([
    ['README.md', '../../README.md'],
    ['extension/README.md', '../README.md'],
  ])('%s cites the shipped version', (_name, rel) => {
    expect(read(rel)).toContain(manifest.version)
  })
})
