// Minimal Web Speech API typings; not in TypeScript's DOM lib.
interface RecognitionResult {
  isFinal: boolean
  0: { transcript: string }
}
export interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<RecognitionResult>
}
export interface Recognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

/** How long a pause has to be before what you said is sent. */
export const SILENCE_MS = 4000
/** A press at least this long is a hold, which sends on release; anything shorter is a tap. */
export const HOLD_MS = 300
const MAX_RESTARTS_WITHOUT_SPEECH = 5

export type SpeechError = 'blocked' | 'no-mic' | 'network' | 'no-speech'

// Errors where restarting can't help, e.g. mic permission denied.
const FATAL_ERRORS: Record<string, SpeechError> = {
  'not-allowed': 'blocked',
  'service-not-allowed': 'blocked',
  'audio-capture': 'no-mic',
  network: 'network',
}

/** The parser only understands English, so use the user's English variant and ignore other locales. */
export function speechLang(languages: readonly string[]): string {
  return languages.find((l) => /^en-/i.test(l)) ?? 'en-US'
}

/** Stand-in for browsers without speech recognition, so the mic still animates. */
export function silentRecognition(): Recognition {
  return {
    continuous: false,
    interimResults: false,
    lang: '',
    onresult: null,
    onerror: null,
    onend: null,
    start() {},
    stop() {},
  }
}

interface Callbacks {
  /** Text heard so far in this utterance, including words not yet final. */
  onTranscript: (text: string) => void
  onListeningChange: (listening: boolean) => void
  onFinal: (text: string) => void
  onError?: (error: SpeechError) => void
}

/**
 * Keeps one utterance open across pauses. Browsers end recognition at the first gap (and Chrome
 * also stops continuous sessions on its own), so this restarts it and sends only after a long silence or a tap.
 */
export function createDictation(rec: Recognition, cb: Callbacks, silenceMs = SILENCE_MS, lang = 'en-US') {
  let active = false
  let heard = ''
  let restarts = 0
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let pressedAt: number | null = null

  rec.continuous = true
  rec.interimResults = true
  rec.lang = lang

  const reset = () => {
    clearTimeout(silenceTimer)
    active = false
    pressedAt = null
    heard = ''
    cb.onTranscript('')
    cb.onListeningChange(false)
  }

  const finish = () => {
    if (!active) return
    const text = heard.trim()
    reset()
    try {
      rec.stop()
    } catch {
      // Already stopped.
    }
    if (text) cb.onFinal(text)
  }

  rec.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]
      if (r.isFinal) heard += (heard ? ' ' : '') + r[0].transcript.trim()
      else interim += r[0].transcript
    }
    restarts = 0
    cb.onTranscript([heard, interim.trim()].filter(Boolean).join(' '))
    clearTimeout(silenceTimer)
    // While held, only letting go sends.
    if (pressedAt === null) silenceTimer = setTimeout(finish, silenceMs)
  }

  rec.onerror = (e) => {
    const error = FATAL_ERRORS[e.error]
    if (error) {
      reset()
      cb.onError?.(error)
    }
  }

  rec.onend = () => {
    if (!active) return
    if (++restarts > MAX_RESTARTS_WITHOUT_SPEECH) {
      if (!heard.trim()) cb.onError?.('no-speech')
      return finish()
    }
    try {
      rec.start()
    } catch {
      finish()
    }
  }

  const start = () => {
    if (active) return
    heard = ''
    restarts = 0
    try {
      rec.start()
    } catch {
      return
    }
    active = true
    cb.onListeningChange(true)
  }

  return {
    start,
    /** Mic button or Space down: starts listening, or sends if a tap already left it open. */
    press() {
      if (active) return finish()
      start()
      if (active) pressedAt = Date.now()
    },
    /** Mic button or Space up: sends after a hold; after a tap, keeps listening until a tap or silence. */
    release() {
      if (pressedAt === null) return
      const held = Date.now() - pressedAt
      pressedAt = null
      if (held >= HOLD_MS) finish()
    },
    /** Tapping the mic again sends what's been said instead of waiting out the silence. */
    finish,
    dispose() {
      clearTimeout(silenceTimer)
      active = false
      rec.onresult = rec.onerror = rec.onend = null
      try {
        rec.stop()
      } catch {
        // Already stopped.
      }
    },
  }
}
