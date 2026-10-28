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
// Errors where restarting can't help, e.g. mic permission denied.
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture'])
const MAX_RESTARTS_WITHOUT_SPEECH = 5

interface Callbacks {
  /** Text heard so far in this utterance, including words not yet final. */
  onTranscript: (text: string) => void
  onListeningChange: (listening: boolean) => void
  onFinal: (text: string) => void
}

/**
 * Keeps one utterance open across pauses. Browsers end recognition at the first gap (and Chrome
 * also stops continuous sessions on its own), so this restarts it and sends only after a long silence or a tap.
 */
export function createDictation(rec: Recognition, cb: Callbacks, silenceMs = SILENCE_MS) {
  let active = false
  let heard = ''
  let restarts = 0
  let silenceTimer: ReturnType<typeof setTimeout> | undefined

  rec.continuous = true
  rec.interimResults = true
  rec.lang = 'en-US'

  const reset = () => {
    clearTimeout(silenceTimer)
    active = false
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
    silenceTimer = setTimeout(finish, silenceMs)
  }

  rec.onerror = (e) => {
    if (FATAL_ERRORS.has(e.error)) {
      reset()
    }
  }

  rec.onend = () => {
    if (!active) return
    if (++restarts > MAX_RESTARTS_WITHOUT_SPEECH) return finish()
    try {
      rec.start()
    } catch {
      finish()
    }
  }

  return {
    start() {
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
