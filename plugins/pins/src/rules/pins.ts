import type { Annotation, PinData, TextRange } from "@ivin/plugin-api/ui"

export interface Pin extends PinData {
  readonly id: string
}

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
