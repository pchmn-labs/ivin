import type { MessageFieldCompletion } from "@ivin/plugin-api/ui"

export interface CompletionWord {
  readonly start: number
  readonly end: number
  readonly query: string
}

// The word the caret is in, when it starts with `trigger` and the caret is past the trigger.
export const completionWord = (
  text: string,
  caret: number | null,
  trigger: string,
  atStart: boolean,
): CompletionWord | null => {
  if (caret === null) return null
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
