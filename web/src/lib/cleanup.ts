// "you know" and "like" are left alone: "let you know" and "I'd like to" are real task text.
const FILLERS = /\b(?:um+|uh+|uhm+|erm+|er|hmm+|mm+)\b[,.]?/gi
const STUTTER = /\b(\w+)(?:[\s,]+\1\b)+/gi
const RESTART = /[\s,.]*\b(?:scratch that|never mind|nevermind)\b[\s,.]*/i
const CORRECTION = /[\s,.]*\b(?:no wait|wait no|actually no|no actually|sorry i mean|no i mean|i mean)\b[\s,.]*/i

const words = (s: string) => s.split(/\s+/).filter(Boolean)
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Applies "X, no wait, Y" by swapping Y in for the end of X. */
function applyCorrection(before: string, after: string): string {
  if (!before || !after) return before || after
  const lead = escapeRe(words(after)[0])
  const anchor = [...before.matchAll(new RegExp(`\\b${lead}\\b`, 'gi'))].at(-1)
  if (anchor?.index !== undefined) return `${before.slice(0, anchor.index)}${after}`
  // No shared word to anchor on, so assume Y replaces as many trailing words of X.
  const kept = words(before).slice(0, -words(after).length)
  return [...kept, after].join(' ')
}

/** Turns a raw speech transcript into what the speaker meant: no fillers, stutters or retracted phrases. */
export function cleanTranscript(raw: string): string {
  let text = raw.replace(FILLERS, ' ').replace(STUTTER, '$1')

  let m: RegExpMatchArray | null
  while ((m = text.match(RESTART))) text = text.slice(m.index! + m[0].length)
  while ((m = text.match(CORRECTION))) {
    const rest = text.slice(m.index! + m[0].length)
    const next = rest.match(CORRECTION)
    const after = next ? rest.slice(0, next.index) : rest
    const tail = next ? rest.slice(next.index) : ''
    text = applyCorrection(text.slice(0, m.index).trim(), after.trim()) + tail
  }

  return text
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/([,.!?])\1+/g, '$1')
    .replace(/^[\s,.]+|[\s,]+$/g, '')
    .replace(/\s+/g, ' ')
}
