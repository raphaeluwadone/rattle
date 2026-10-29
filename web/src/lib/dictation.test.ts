import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDictation, HOLD_MS, speechLang, type Recognition, type SpeechError } from './dictation'

class FakeRecognition implements Recognition {
  continuous = false
  interimResults = false
  lang = ''
  onresult: Recognition['onresult'] = null
  onerror: Recognition['onerror'] = null
  onend: Recognition['onend'] = null
  running = false
  starts = 0
  private results: { isFinal: boolean; 0: { transcript: string } }[] = []

  start() {
    if (this.running) throw new Error('already started')
    this.running = true
    this.starts++
    this.results = []
  }
  stop() {
    this.running = false
  }
  /** Browser ended the session by itself, e.g. after a pause. */
  endOnItsOwn() {
    this.running = false
    this.onend?.()
  }
  say(transcript: string, isFinal = true) {
    const last = this.results.at(-1)
    if (last && !last.isFinal) this.results.pop()
    this.results.push({ isFinal, 0: { transcript } })
    this.onresult?.({ resultIndex: this.results.length - 1, results: this.results })
  }
}

let rec: FakeRecognition
let sent: string[]
let transcript: string
let listening: boolean
let errors: SpeechError[]

const setup = (lang?: string) =>
  createDictation(
    rec,
    {
      onTranscript: (t) => (transcript = t),
      onListeningChange: (l) => (listening = l),
      onFinal: (t) => sent.push(t),
      onError: (e) => errors.push(e),
    },
    4000,
    lang,
  )

beforeEach(() => {
  vi.useFakeTimers()
  rec = new FakeRecognition()
  sent = []
  transcript = ''
  listening = false
  errors = []
})
afterEach(() => vi.useRealTimers())

describe('dictation', () => {
  it('keeps one utterance open across pauses the browser treats as the end', () => {
    const d = setup()
    d.start()
    rec.say('remind me to call')
    rec.endOnItsOwn()
    vi.advanceTimersByTime(2000)
    expect(sent).toEqual([])
    expect(rec.running).toBe(true)
    expect(listening).toBe(true)

    rec.say('mom tomorrow')
    expect(transcript).toBe('remind me to call mom tomorrow')
    vi.advanceTimersByTime(4000)
    expect(sent).toEqual(['remind me to call mom tomorrow'])
    expect(listening).toBe(false)
    expect(rec.running).toBe(false)
  })

  it('shows words still being recognised without committing them', () => {
    const d = setup()
    d.start()
    rec.say('buy oat', false)
    expect(transcript).toBe('buy oat')
    rec.say('buy oat milk')
    expect(transcript).toBe('buy oat milk')
  })

  it('each new word restarts the silence countdown', () => {
    const d = setup()
    d.start()
    rec.say('one')
    vi.advanceTimersByTime(3500)
    rec.say('two')
    vi.advanceTimersByTime(3500)
    expect(sent).toEqual([])
    vi.advanceTimersByTime(500)
    expect(sent).toEqual(['one two'])
  })

  it('never sends before anything is said', () => {
    const d = setup()
    d.start()
    vi.advanceTimersByTime(60_000)
    expect(sent).toEqual([])
    expect(listening).toBe(true)
  })

  it('tapping the mic again sends straight away', () => {
    const d = setup()
    d.start()
    rec.say('pick up dry cleaning')
    d.finish()
    expect(sent).toEqual(['pick up dry cleaning'])
    vi.advanceTimersByTime(10_000)
    expect(sent).toHaveLength(1)
  })

  it('tapping with nothing said just stops', () => {
    const d = setup()
    d.start()
    d.finish()
    expect(sent).toEqual([])
    expect(listening).toBe(false)
  })

  it('gives up on a denied microphone', () => {
    const d = setup()
    d.start()
    rec.onerror?.({ error: 'not-allowed' })
    rec.endOnItsOwn()
    expect(listening).toBe(false)
    expect(rec.starts).toBe(1)
  })

  it('stops restarting if the browser keeps ending without hearing anything', () => {
    const d = setup()
    d.start()
    for (let i = 0; i < 10; i++) if (rec.running) rec.endOnItsOwn()
    expect(listening).toBe(false)
    expect(rec.starts).toBeLessThanOrEqual(6)
  })

  it('reports why it gave up', () => {
    const d = setup()
    d.start()
    rec.onerror?.({ error: 'not-allowed' })
    d.start()
    rec.onerror?.({ error: 'audio-capture' })
    d.start()
    rec.onerror?.({ error: 'network' })
    expect(errors).toEqual(['blocked', 'no-mic', 'network'])
  })

  it('keeps going through a short no-speech error', () => {
    const d = setup()
    d.start()
    rec.onerror?.({ error: 'no-speech' })
    rec.endOnItsOwn()
    expect(listening).toBe(true)
    expect(errors).toEqual([])
  })

  it('says it heard nothing when the browser keeps ending without speech', () => {
    const d = setup()
    d.start()
    for (let i = 0; i < 10; i++) if (rec.running) rec.endOnItsOwn()
    expect(errors).toEqual(['no-speech'])
  })

  it('listens in the language it is given', () => {
    setup('en-GB')
    expect(rec.lang).toBe('en-GB')
  })
})

describe('hold and tap', () => {
  it('sends on release after a hold', () => {
    const d = setup()
    d.press()
    rec.say('buy stamps')
    vi.advanceTimersByTime(HOLD_MS + 500)
    d.release()
    expect(sent).toEqual(['buy stamps'])
    expect(listening).toBe(false)
  })

  it('does not send on a pause while still held', () => {
    const d = setup()
    d.press()
    rec.say('call the')
    vi.advanceTimersByTime(10_000)
    expect(sent).toEqual([])
    rec.say('plumber')
    d.release()
    expect(sent).toEqual(['call the plumber'])
  })

  it('keeps listening after a tap and sends on the next tap', () => {
    const d = setup()
    d.press()
    vi.advanceTimersByTime(100)
    d.release()
    expect(listening).toBe(true)
    rec.say('water the plants')
    d.press()
    d.release()
    expect(sent).toEqual(['water the plants'])
    expect(listening).toBe(false)
  })

  it('sends after the silence when a tap left it open', () => {
    const d = setup()
    d.press()
    d.release()
    rec.say('book flights')
    vi.advanceTimersByTime(4000)
    expect(sent).toEqual(['book flights'])
  })
})

describe('speechLang', () => {
  it("picks the user's English variant", () => {
    expect(speechLang(['en-GB', 'en'])).toBe('en-GB')
    expect(speechLang(['fr-FR', 'en-AU'])).toBe('en-AU')
  })

  it('falls back to US English', () => {
    expect(speechLang(['fr-FR', 'de'])).toBe('en-US')
    expect(speechLang([])).toBe('en-US')
  })
})
