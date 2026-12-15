import type { Annotation, Json, TextRange } from "@ivin/plugin-api/ui"

export interface PinData {
  readonly itemId: string
  readonly position: number
  readonly role: "user" | "assistant"
  // When the message was sent, which the list shows.
  readonly at: number
  // The pinned part; absent for a whole message.
  readonly range?: TextRange
  // The message's start, for a whole message.
  readonly excerpt?: string
}

export interface Pin extends PinData {
  readonly id: string
}

const EXCERPT_LENGTH = 300

const isRange = (value: unknown): value is TextRange =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as TextRange).start === "number" &&
  typeof (value as TextRange).end === "number" &&
  typeof (value as TextRange).text === "string"

// An annotation written by an older or a foreign writer that does not hold a pin is left out.
export const pinOf = (annotation: Annotation): Pin | null => {
  const data = annotation.data as Partial<Record<keyof PinData, unknown>> | null
  if (typeof data !== "object" || data === null) return null
  const { itemId, position, role, at, range, excerpt } = data
  if (typeof itemId !== "string" || typeof position !== "number" || typeof at !== "number")
    return null
  if (role !== "user" && role !== "assistant") return null
  if (range !== undefined && !isRange(range)) return null
  return {
    id: annotation.id,
    itemId,
    position,
    role,
    at,
    ...(range !== undefined && { range }),
    ...(typeof excerpt === "string" && { excerpt }),
  }
}

// In transcript order: by message, then by where the part starts, a whole message first.
export const pinsInOrder = (annotations: ReadonlyArray<Annotation>): ReadonlyArray<Pin> =>
  annotations
    .filter((annotation) => annotation.ns === "pins")
    .map(pinOf)
    .filter((pin): pin is Pin => pin !== null)
    .toSorted((a, b) => a.position - b.position || (a.range?.start ?? -1) - (b.range?.start ?? -1))

export const wholePin = (pins: ReadonlyArray<Pin>, itemId: string) =>
  pins.find((pin) => pin.itemId === itemId && pin.range === undefined)

export const partsOf = (pins: ReadonlyArray<Pin>, itemId: string) =>
  pins.filter((pin) => pin.itemId === itemId && pin.range !== undefined)

// Markdown read as plain text, for a list row.
const ATTACHED_FILE = /<attached-file[^>]*>(?:[^\n]*?[/\\])?([^<\n/\\]*)<\/attached-file>/

const cleaned = (text: string) =>
  text
    .replace(/\[Image #\d+\]/g, "")
    .replace(/^#+\s+/gm, "")
    .replace(/\*\*|__|`/g, "")

// A file's name is put back after the cleanup, which would strip `__` or `[Image #1]` from it.
export const plainText = (text: string) =>
  text
    .replace(/<pasted-text[^>]*>[\s\S]*?<\/pasted-text>/g, "[Pasted text]")
    .split(ATTACHED_FILE)
    .map((piece, i) => (i % 2 === 1 ? `[${piece}]` : cleaned(piece)))
    .join("")
    .replace(/\s+/g, " ")
    .trim()

export const excerptOf = (text: string) => plainText(text).slice(0, EXCERPT_LENGTH)

export const pinText = (pin: Pin) => (pin.range ? plainText(pin.range.text) : (pin.excerpt ?? ""))

// The pin after (or before) the one jumped to last, going round; the first (or last) when none was.
export const stepPin = (
  pins: ReadonlyArray<Pin>,
  lastId: string | undefined,
  step: 1 | -1,
): Pin | undefined => {
  if (pins.length === 0) return undefined
  const at = pins.findIndex((pin) => pin.id === lastId)
  if (at === -1) return step === 1 ? pins[0] : pins.at(-1)
  return pins[(at + step + pins.length) % pins.length]
}

export const isPinData = (value: Json): value is Json & PinData =>
  pinOf({ id: "", ns: "pins", data: value } as Annotation) !== null

export const pinArgs = (sessionId: string, pins: ReadonlyArray<PinData>) =>
  ({ sessionId, pins }) as unknown as Json
