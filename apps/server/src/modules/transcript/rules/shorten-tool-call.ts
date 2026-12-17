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

const shortenValue = (
  value: unknown,
  path: string,
  fields: ShortenedInputField[],
  remaining: { left: number },
): unknown => {
  if (typeof value === "string") {
    if (value.length <= remaining.left) {
      remaining.left -= value.length
      return value
    }
    fields.push({ path, size: value.length })
    const kept = value.slice(0, Math.max(0, remaining.left))
    remaining.left -= kept.length
    return kept
  }
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((entry, index) => {
      const shortened = shortenValue(
        entry,
        path === "" ? String(index) : `${path}.${index}`,
        fields,
        remaining,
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
      const shortened = shortenValue(entry, path === "" ? key : `${path}.${key}`, fields, remaining)
      next[key] = shortened
      if (shortened !== entry) changed = true
    }
    return changed ? next : value
  }
  return value
}

const shortenInput = (input: unknown) => {
  const fields: ShortenedInputField[] = []
  return {
    input: shortenValue(input, "", fields, { left: SHORT_TEXT_LIMIT }),
    inputSizes: fields,
  }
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

// The event as a plugin's `transcript.onEvent` sees it: stored whole, shortened on the way out.
export const shortenEvent = (event: TranscriptEvent): TranscriptEvent => {
  if (event.type === "tool_call") {
    return { ...event, ...shortenInput(event.input) }
  }
  if (event.type === "tool_result") {
    return { ...event, output: clip(event.output), outputSize: event.output.length }
  }
  return event
}
