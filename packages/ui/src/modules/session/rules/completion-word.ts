import type { MessageFieldCompletion } from "@ivin/plugin-api/ui"

export interface CompletionWord {
  readonly start: number
  readonly end: number
  readonly query: string
}

// A quoted word (`@"my folder/`) runs over spaces, to its closing quote or the end of its line.
const quotedWord = (text: string, caret: number, trigger: string): CompletionWord | null => {
  const start = text.slice(0, caret).lastIndexOf(`${trigger}"`)
  if (start === -1 || (start > 0 && !/\s/.test(text[start - 1]!))) return null
  const queryStart = start + trigger.length + 1
  if (/["\n]/.test(text.slice(queryStart, caret))) return null
  const queryEnd = caret + (/^[^"\n]*/.exec(text.slice(caret))?.[0].length ?? 0)
  return {
    start,
    end: text[queryEnd] === '"' ? queryEnd + 1 : queryEnd,
    query: text.slice(queryStart, queryEnd),
  }
}

// The word the caret is in, when it starts with `trigger` and the caret is past the trigger.
export const completionWord = (
  text: string,
  caret: number | null,
  trigger: string,
  atStart: boolean,
): CompletionWord | null => {
  if (caret === null) return null
  const quoted = quotedWord(text, caret, trigger)
  if (quoted !== null) return atStart && quoted.start !== 0 ? null : quoted
  const start = text.slice(0, caret).search(/\S*$/)
  if (atStart && start !== 0) return null
  if (!text.startsWith(trigger, start) || caret < start + trigger.length) return null
  const end = caret + (/^\S*/.exec(text.slice(caret))?.[0].length ?? 0)
  return { start, end, query: text.slice(start + trigger.length, end) }
}

// Escape closes the sheet on this word until it changes.
export const wordKey = (start: number, word: string) => `${start}:${word}`

export const pickedText = (
  word: CompletionWord,
  trigger: string,
  inserted: string,
  text: string,
  keepOpen: boolean,
) => `${trigger}${inserted}${keepOpen || /^\s/.test(text.slice(word.end)) ? "" : " "}`

export const chosenWordEnd = (text: string, completion: MessageFieldCompletion): number | null => {
  if (!completion.atStart) return null
  const word = /^\S+/.exec(text)?.[0]
  if (word === undefined || !word.startsWith(completion.trigger)) return null
  const label = word.slice(completion.trigger.length)
  return completion.items(label).some((item) => item.label === label) ? word.length : null
}
