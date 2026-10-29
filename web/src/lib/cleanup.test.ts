import { describe, expect, it } from 'vitest'
import { cleanTranscript } from './cleanup'

describe('cleanTranscript', () => {
  it('drops filler words and stutters', () => {
    expect(cleanTranscript('um add uh buy milk')).toBe('add buy milk')
    expect(cleanTranscript('remind me to to call the the dentist')).toBe('remind me to call the dentist')
    expect(cleanTranscript('Hmm, mark rent as done.')).toBe('mark rent as done.')
  })

  it('keeps phrases that only look like filler', () => {
    expect(cleanTranscript('remind me to let you know about lunch')).toBe('remind me to let you know about lunch')
    expect(cleanTranscript("I'd like to book flights")).toBe("I'd like to book flights")
  })

  it('anchors a correction on a word it repeats', () => {
    expect(cleanTranscript('add buy milk, no wait, buy oat milk')).toBe('add buy oat milk')
    expect(cleanTranscript('move dentist to friday actually no to monday')).toBe('move dentist to monday')
    expect(cleanTranscript('add call mom sorry I mean call dad')).toBe('add call dad')
  })

  it('replaces trailing words when the correction shares none', () => {
    expect(cleanTranscript('call mom tomorrow no wait friday')).toBe('call mom friday')
    expect(cleanTranscript('remind me to water plants at 5 I mean 6')).toBe('remind me to water plants at 6')
  })

  it('applies several corrections in order', () => {
    expect(cleanTranscript('pay rent monday no wait tuesday i mean wednesday')).toBe('pay rent wednesday')
  })

  it('treats scratch that as starting over', () => {
    expect(cleanTranscript('add buy milk scratch that add buy eggs')).toBe('add buy eggs')
    expect(cleanTranscript('delete everything, never mind')).toBe('')
  })

  it('drops a correction marker with nothing before it', () => {
    expect(cleanTranscript('I mean add groceries')).toBe('add groceries')
  })
})
