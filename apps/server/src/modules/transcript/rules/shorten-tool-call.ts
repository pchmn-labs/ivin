import { fileChangeOf } from "@ivin/plugin-api/file-changes"
import type {
  ShortenedInputField,
  ToolCallItem,
  TranscriptEvent,
  TranscriptItem,
} from "@ivin/contracts/transcript"

// Long text sent to the window keeps this many characters; the rest is read when it is shown.
export const SHORT_TEXT_LIMIT = 4_096

const clip = (text: string): string =>
  text.length > SHORT_TEXT_LIMIT ? text.slice(0, SHORT_TEXT_LIMIT) : text

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const stringLengths = (value: unknown, found: number[] = []): number[] => {
  if (typeof value === "string") found.push(value.length)
  else if (Array.isArray(value)) for (const entry of value) stringLengths(entry, found)
  else if (isRecord(value)) for (const entry of Object.values(value)) stringLengths(entry, found)
  return found
}

// Shortest strings are kept first, so a path or a command survives a long content field before it.
const keptLengths = (lengths: readonly number[]): number[] => {
  const kept = lengths.map(() => 0)
  let left = SHORT_TEXT_LIMIT
  for (const index of Array.from(lengths.keys()).sort((x, y) => lengths[x]! - lengths[y]!)) {
    kept[index] = Math.min(lengths[index]!, left)
    left -= kept[index]
  }
  return kept
}

const shortenValue = (
  value: unknown,
  path: string,
  fields: ShortenedInputField[],
  kept: { readonly lengths: readonly number[]; next: number },
): unknown => {
  if (typeof value === "string") {
    const length = kept.lengths[kept.next++]!
    if (length === value.length) return value
    fields.push({ path, size: value.length })
    return value.slice(0, length)
  }
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((entry, index) => {
      const shortened = shortenValue(
        entry,
        path === "" ? String(index) : `${path}.${index}`,
        fields,
        kept,
      )
      if (shortened !== entry) changed = true
      return shortened
    })
    return changed ? next : value
  }
  if (isRecord(value)) {
    let changed = false
    const next: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      const shortened = shortenValue(entry, path === "" ? key : `${path}.${key}`, fields, kept)
      next[key] = shortened
      if (shortened !== entry) changed = true
    }
    return changed ? next : value
  }
  return value
}

const shortenInput = (input: unknown) => {
  const fields: ShortenedInputField[] = []
  const kept = { lengths: keptLengths(stringLengths(input)), next: 0 }
  return { input: shortenValue(input, "", fields, kept), inputSizes: fields }
}

const shortenToolCall = (item: ToolCallItem): ToolCallItem => {
  // A running call's row cannot reload its input, so it keeps it whole until its result arrives.
  if (item.status === "running") return item
  // Items derived since the counts were stored already carry them, so a page read builds no diff.
  const change = item.fileChange !== undefined ? item.fileChange : fileChangeOf(item)
  return {
    ...item,
    ...shortenInput(item.input),
    output: item.output === null ? null : clip(item.output),
    outputSize: item.output?.length ?? 0,
    fileChange: change,
  }
}

export const shortenItem = (item: TranscriptItem): TranscriptItem =>
  item.type === "tool_call" ? shortenToolCall(item) : item

// The event as a plugin's `transcript.event` handler gets it: stored whole, shortened on the way out.
export const shortenEvent = (event: TranscriptEvent): TranscriptEvent => {
  if (event.type === "tool_call") {
    return { ...event, ...shortenInput(event.input) }
  }
  if (event.type === "tool_result") {
    return { ...event, output: clip(event.output), outputSize: event.output.length }
  }
  return event
}
