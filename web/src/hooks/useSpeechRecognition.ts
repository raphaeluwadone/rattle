import { useEffect, useRef, useState } from 'react'
import { createDictation, type Recognition } from '../lib/dictation'
import { useLatest } from './useLatest'

type RecognitionCtor = new () => Recognition

function getRecognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/** Tap to start, tap again (or pause for a few seconds) to send. Without browser support, `listening` still toggles so the mic animates. */
export function useSpeechRecognition(onFinal: (text: string) => void) {
  const [supported] = useState(() => getRecognitionCtor() !== undefined)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const dictation = useRef<ReturnType<typeof createDictation> | null>(null)
  const onFinalRef = useLatest(onFinal)

  useEffect(() => {
    const Ctor = getRecognitionCtor()
    if (!Ctor) return
    const d = createDictation(new Ctor(), {
      onTranscript: setInterim,
      onListeningChange: setListening,
      onFinal: (text) => onFinalRef.current(text),
    })
    dictation.current = d
    return () => d.dispose()
  }, [onFinalRef])

  const toggle = () => {
    const d = dictation.current
    if (!d) return setListening((l) => !l)
    if (listening) d.finish()
    else d.start()
  }

  return { supported, listening, interim, toggle }
}
