import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createSecretBox } from '../src/lib/secretBox.ts'

const box = createSecretBox(randomBytes(32).toString('base64'))

describe('secret box', () => {
  it('round-trips and never repeats ciphertext', () => {
    const a = box.seal('refresh-token')
    expect(box.open(a)).toBe('refresh-token')
    expect(box.seal('refresh-token')).not.toBe(a)
  })

  it('rejects tampered ciphertext and the wrong key', () => {
    const sealed = box.seal('refresh-token')
    const [iv, tag, data] = sealed.split('.')
    const flipped = Buffer.from(data, 'base64url')
    flipped[0] ^= 1
    expect(() => box.open([iv, tag, flipped.toString('base64url')].join('.'))).toThrow()
    expect(() => createSecretBox(randomBytes(32).toString('base64')).open(sealed)).toThrow()
  })

  it('refuses a key of the wrong length', () => {
    expect(() => createSecretBox(randomBytes(16).toString('base64'))).toThrow(/32 bytes/)
  })
})
