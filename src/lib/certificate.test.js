import { describe, expect, it } from 'vitest'
import { certificatePath, parseCertificatePath } from './certificate.js'

describe('certificate share path', () => {
  it('encodes only counts and years', () => {
    const path = certificatePath({
      buried: 1847,
      oldest: '2009-03-01T00:00:00.000Z',
      newest: '2024-11-01T00:00:00.000Z',
    })
    expect(path).toBe('/laid/1847/2009-2024')
    expect(path).not.toMatch(/http/)
    expect(parseCertificatePath('1847', '2009-2024')).toEqual({ buried: 1847, from: '2009', to: '2024' })
  })
})
