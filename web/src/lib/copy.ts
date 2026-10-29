import type { SpeechError } from './dictation'

export const WITTY_ADD = [
  'Noted. Added to the pile.',
  "Done. One more thing to pretend you'll get to today.",
  'Locked in. Future you says thanks.',
  'Added. Try not to add three more right after this.',
  'Got it. Filed under "definitely happening."',
]
export const WITTY_COMPLETE = [
  'Checked off. Look at you go.',
  'Done and dusted. Confetti not included.',
  'Marked complete. One step closer to inbox zero of the soul.',
  'Crossed off. Savor it.',
]
export const WITTY_REOPEN = ['Reopened. No judgment.', 'Back on the list it goes.', "Undone. We've all been there."]
export const WITTY_DELETE = ['Gone. Like it never happened.', 'Deleted. Out of sight, out of mind.', 'Removed. Tidy.']
export const WITTY_EDIT = ['Updated.', 'Retitled. New name, same procrastination.', 'Changed it.']
export const WITTY_STEPS = ['On the checklist.', 'Added. The list grows.', 'Got it, tacked on.']
export const WITTY_NOMATCH = [
  "I don't see anything like that on your list.",
  "Couldn't find that one. Want to add it instead?",
  'Nothing matches that. Double-check the name?',
]

export const GREETING = "Hey, I'm listening whenever you're ready. Type below, or hold the mic (or Space) and talk."
export const overdueGreeting = (n: number) =>
  `Morning. You've got ${n} overdue task${n > 1 ? 's' : ''} giving you the side-eye. Want to tackle one, or just talk to me?`
export const NO_SPEECH = "Voice capture isn't available in this browser, so the mic is just for show. Type below to add something."
export const SPEECH_ERRORS: Record<SpeechError, string> = {
  blocked: "I can't hear you: mic access is blocked. Allow it in your browser's site settings and try again.",
  'no-mic': "I can't find a microphone. Plug one in, or check which one your browser is using.",
  network: 'Voice needs a connection and I lost it. Try again, or type below.',
  'no-speech': "I didn't catch anything, so I stopped listening. Tap the mic when you're ready.",
}
export const VOICE_PREVIEW = "Hey, this is how I'll sound from now on: quirky and carefree, as promised."
export const CLEARED = 'Wiped the slate clean. Scary, but refreshing.'

export function pick(pool: readonly string[]): string {
  return pool[Math.floor(Math.random() * pool.length)]
}
