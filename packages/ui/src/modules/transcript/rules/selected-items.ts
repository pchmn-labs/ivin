export interface ItemPart {
  readonly id: string
  readonly text: string
}

// A turn's row is drawn anew when its first items load, so the parts it held are kept from when they were drawn.
export const keepParts = (
  kept: ReadonlyArray<ItemPart>,
  covered: ReadonlyArray<ItemPart>,
  drawn: ReadonlySet<string>,
): ReadonlyArray<ItemPart> => [
  ...kept.filter((part) => !drawn.has(part.id) && !covered.some((c) => c.id === part.id)),
  ...covered,
]

export const inTranscriptOrder = (
  parts: ReadonlyArray<ItemPart>,
  ids: ReadonlyArray<string>,
): ReadonlyArray<ItemPart> => {
  const at = new Map(ids.map((id, index) => [id, index]))
  return parts.toSorted((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity))
}

// The browser's text keeps the line breaks between blocks; it only lacks the rows no longer drawn.
export const selectedText = (
  parts: ReadonlyArray<ItemPart>,
  drawn: ReadonlySet<string>,
  browserText: string,
): string =>
  parts.every((part) => drawn.has(part.id))
    ? browserText
    : parts.map((part) => part.text).join("\n\n")
