import { useEffect, useRef, useState } from 'react'
import { createDictation, SILENCE_MS, silentRecognition, speechLang, type Recognition, type SpeechError } from '../lib/dictation'
import { useLatest } from './useLatest'

type RecognitionCtor = new () => Recognition

function getRecognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

interface Options {
  onFinal: (text: string) => void
  onError: (error: SpeechError) => void
}

/** Hold to talk and send on release, or tap to start and tap again (or pause) to send. */
export function useSpeechRecognition(options: Options) {
  const [supported] = useState(() => getRecognitionCtor() !== undefined)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const dictation = useRef<ReturnType<typeof createDictation> | null>(null)
  const latest = useLatest(options)

  useEffect(() => {
    const Ctor = getRecognitionCtor()
    const d = createDictation(
      Ctor ? new Ctor() : silentRecognition(),
      {
        onTranscript: setInterim,
        onListeningChange: setListening,
        onFinal: (text) => latest.current.onFinal(text),
        onError: (error) => latest.current.onError(error),
      },
      SILENCE_MS,
      speechLang(navigator.languages),
    )
    dictation.current = d
    return () => d.dispose()
  }, [latest])

  const press = () => dictation.current?.press()
  const release = () => dictation.current?.release()
  /** For Enter on the mic button: start, or send. */
  const toggle = () => (listening ? dictation.current?.finish() : dictation.current?.start())

  return { supported, listening, interim, press, release, toggle }
}
