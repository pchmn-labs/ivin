export type TextPiece =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "reference"; readonly index: number; readonly text: string }

// Null for a pattern that matches empty text, which would split the text at every character.
export const searchPattern = (pattern: RegExp): RegExp | null => {
  const search = new RegExp(pattern.source, `${pattern.flags.replace(/[gy]/g, "")}g`)
  return search.test("") ? null : search
}

// `patterns` come from `searchPattern`; at one position, the first pattern wins.
export const splitTextReferences = (
  text: string,
  patterns: ReadonlyArray<RegExp>,
): ReadonlyArray<TextPiece> => {
  const pieces: TextPiece[] = []
  let at = 0
  while (at < text.length) {
    let found: { index: number; start: number; end: number } | null = null
    for (const [index, pattern] of patterns.entries()) {
      pattern.lastIndex = at
      const match = pattern.exec(text)
      if (match === null || (found !== null && match.index >= found.start)) continue
      found = { index, start: match.index, end: match.index + match[0].length }
    }
    if (found === null) break
    if (found.start > at) pieces.push({ kind: "text", text: text.slice(at, found.start) })
    pieces.push({ kind: "reference", index: found.index, text: text.slice(found.start, found.end) })
    at = found.end
  }
  if (at < text.length) pieces.push({ kind: "text", text: text.slice(at) })
  return pieces
}

// A user's message is plain text: its inline code and its image markers keep their `#`.
const KEPT_IN_MESSAGE = /`[^`\n]+`|\[Image #\d+\]/g

export const splitMessageReferences = (
  text: string,
  patterns: ReadonlyArray<RegExp>,
): ReadonlyArray<TextPiece> => {
  const pieces: TextPiece[] = []
  let at = 0
  for (const kept of text.matchAll(KEPT_IN_MESSAGE)) {
    pieces.push(...splitTextReferences(text.slice(at, kept.index), patterns))
    pieces.push({ kind: "text", text: kept[0] })
    at = kept.index + kept[0].length
  }
  pieces.push(...splitTextReferences(text.slice(at), patterns))
  return pieces
}

interface HastText {
  readonly type: "text"
  readonly value: string
}

interface HastElement {
  readonly type: "element"
  readonly tagName: string
  readonly properties: Record<string, unknown>
  children: HastNode[]
}

interface HastParent {
  readonly type: string
  children?: HastNode[]
}

type HastNode = HastText | HastElement | HastParent

export const REFERENCE_PROPERTY = "dataIvReference"

const SKIPPED = new Set(["code", "pre"])

const referenceSpan = (index: number, child: HastNode): HastElement => ({
  type: "element",
  tagName: "span",
  properties: { [REFERENCE_PROPERTY]: index },
  children: [child],
})

// A bare URL, which GFM turns into a link whose text is its address; `www.` ones get `http://`.
const ownAddress = (link: HastElement): string | null => {
  const [only, ...rest] = link.children
  if (only?.type !== "text" || rest.length > 0) return null
  const text = (only as HastText).value
  const href = link.properties.href
  return href === text || href === `http://${text}` ? text : null
}

const wholeMatch = (text: string, patterns: ReadonlyArray<RegExp>): number | null => {
  for (const [index, pattern] of patterns.entries()) {
    pattern.lastIndex = 0
    const match = pattern.exec(text)
    if (match?.index === 0 && match[0].length === text.length) return index
  }
  return null
}

const transform = (node: HastParent, patterns: ReadonlyArray<RegExp>) => {
  if (node.children === undefined) return
  node.children = node.children.flatMap((child): HastNode[] => {
    if (child.type === "element" && (child as HastElement).tagName === "a") {
      const address = ownAddress(child as HastElement)
      const index = address === null ? null : wholeMatch(address, patterns)
      // The link stays inside, for the component to draw while it does not know better.
      return [index === null ? child : referenceSpan(index, child)]
    }
    if (child.type === "text") {
      const pieces = splitTextReferences((child as HastText).value, patterns)
      if (pieces.length === 1 && pieces[0]!.kind === "text") return [child]
      return pieces.map((piece) =>
        piece.kind === "text"
          ? { type: "text", value: piece.text }
          : referenceSpan(piece.index, { type: "text", value: piece.text }),
      )
    }
    if (child.type === "element" && SKIPPED.has((child as HastElement).tagName)) return [child]
    transform(child, patterns)
    return [child]
  })
}

// A rehype plugin: each match, and each bare URL a pattern matches whole (with its link inside), becomes `<span data-iv-reference="<pattern index>">`.
export const rehypeTextReferences = (patterns: ReadonlyArray<RegExp>) => (tree: HastParent) =>
  transform(tree, patterns)
