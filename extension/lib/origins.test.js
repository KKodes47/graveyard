import { describe, expect, it } from 'vitest'
import { ALLOWED_ORIGINS, isAllowedOrigin, isAppUrl } from './origins.js'

describe('allowed origins', () => {
  it('trusts only the app running on this computer', () => {
    expect(isAllowedOrigin('http://127.0.0.1:5173')).toBe(true)
    expect(isAllowedOrigin('http://localhost:5173')).toBe(true)
    expect(ALLOWED_ORIGINS.every((origin) => origin.startsWith('http://'))).toBe(true)
    expect(isAllowedOrigin('https://graveyard.example')).toBe(false)
    expect(isAllowedOrigin('https://evil.example')).toBe(false)
    expect(isAllowedOrigin('https://preview.graveyard.example')).toBe(false)
  })
})

describe('isAppUrl', () => {
  it('accepts the local app and its paths', () => {
    expect(isAppUrl('http://127.0.0.1:5173/clean')).toBe(true)
    expect(isAppUrl('http://localhost:5173/apply')).toBe(true)
  })

  it('rejects a host that merely starts with an app origin', () => {
    expect(isAppUrl('http://127.0.0.1:5173.evil.com/')).toBe(false)
    expect(isAppUrl('http://localhost:5173.evil.com/x')).toBe(false)
  })

  it('rejects a different port, scheme, or host', () => {
    expect(isAppUrl('http://127.0.0.1:6000/')).toBe(false)
    expect(isAppUrl('https://127.0.0.1:5173/')).toBe(false)
    expect(isAppUrl('https://graveyard.example/')).toBe(false)
    expect(isAppUrl('https://evil.example/')).toBe(false)
    expect(isAppUrl('')).toBe(false)
  })
})
