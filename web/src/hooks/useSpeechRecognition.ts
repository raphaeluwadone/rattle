import { useEffect, useRef, useState } from 'react'
import { useLatest } from './useLatest'

// Minimal Web Speech API typings; not in TypeScript's DOM lib.
interface RecognitionResult {
  isFinal: boolean
  0: { transcript: string }
}
interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<RecognitionResult>
}
interface Recognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type RecognitionCtor = new () => Recognition

function getRecognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/** Push-to-toggle speech capture. Without browser support, `listening` still toggles so the mic animates. */
export function useSpeechRecognition(onFinal: (text: string) => void) {
  const [supported] = useState(() => getRecognitionCtor() !== undefined)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const recRef = useRef<Recognition | null>(null)
  const onFinalRef = useLatest(onFinal)

  useEffect(() => {
    const Ctor = getRecognitionCtor()
    if (!Ctor) return
    const rec = new Ctor()
    rec.continuous = false
    rec.interimResults = true
    rec.lang = 'en-US'
    rec.onresult = (e) => {
      let finalText = ''
      let interimText = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interimText += r[0].transcript
      }
      if (interimText) setInterim(interimText)
      if (finalText) {
        setInterim('')
        onFinalRef.current(finalText.trim())
      }
    }
    rec.onerror = rec.onend = () => {
      setListening(false)
      setInterim('')
    }
    recRef.current = rec
    return () => {
      rec.onresult = rec.onerror = rec.onend = null
      try {
        rec.stop()
      } catch {
        // Already stopped.
      }
    }
  }, [onFinalRef])

  const toggle = () => {
    const rec = recRef.current
    if (listening) {
      try {
        rec?.stop()
      } catch {
        // Already stopped.
      }
      setListening(false)
      setInterim('')
      return
    }
    if (!rec) {
      setListening(true)
      return
    }
    try {
      rec.start()
      setListening(true)
    } catch {
      // start() throws if a session is already running.
    }
  }

  return { supported, listening, interim, toggle }
}
