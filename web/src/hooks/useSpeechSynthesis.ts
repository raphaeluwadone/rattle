import { useCallback, useEffect, useState } from 'react'
import { useLatest } from './useLatest'

export function useSpeechSynthesis(enabled: boolean, voiceURI: string) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const latest = useLatest({ enabled, voiceURI, voices })

  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const load = () => setVoices(synth.getVoices().filter((v) => v.lang.startsWith('en')))
    load()
    synth.addEventListener('voiceschanged', load)
    return () => synth.removeEventListener('voiceschanged', load)
  }, [])

  const speak = useCallback((text: string, { force = false } = {}) => {
    const synth = window.speechSynthesis
    const { enabled, voiceURI, voices } = latest.current
    if (!synth || (!enabled && !force)) return
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.rate = 1.05
    u.pitch = 1.05
    const voice = voices.find((v) => v.voiceURI === voiceURI) ?? voices[0]
    if (voice) u.voice = voice
    synth.speak(u)
  }, [latest])

  return { voices, speak }
}
