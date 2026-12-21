export interface SlotDeclaration {
  readonly name: string
  readonly props: string
  readonly doc: string | null
}

const opening = new Set(["{", "(", "["])
const closing = new Set(["}", ")", "]"])

// The index after the string, template or comment that starts at `at`; `at` when none does.
const skipLiteral = (text: string, at: number) => {
  const char = text[at]
  if (char === '"' || char === "'" || char === "`") {
    let index = at + 1
    while (index < text.length && text[index] !== char) index += text[index] === "\\" ? 2 : 1
    return index + 1
  }
  if (text.startsWith("//", at)) {
    const end = text.indexOf("\n", at)
    return end === -1 ? text.length : end
  }
  if (text.startsWith("/*", at)) {
    const end = text.indexOf("*/", at + 2)
    return end === -1 ? text.length : end + 2
  }
  return at
}

// The index of the `}` that closes the `{` at `open`, or -1.
const closingBrace = (text: string, open: number) => {
  let depth = 0
  let index = open
  while (index < text.length) {
    const skipped = skipLiteral(text, index)
    if (skipped !== index) {
      index = skipped
      continue
    }
    const char = text[index]
    if (char === "{") depth++
    else if (char === "}" && --depth === 0) return index
    index++
  }
  return -1
}

const bodyAfter = (text: string, pattern: RegExp) => {
  for (const match of text.matchAll(pattern)) {
    const open = match.index + match[0].length - 1
    const close = closingBrace(text, open)
    if (close !== -1) return text.slice(open + 1, close)
  }
  return null
}

const commentText = (comment: string) =>
  comment.startsWith("//")
    ? comment.slice(2).trim()
    : comment
        .slice(2, -2)
        .split("\n")
        .map((line) => line.replace(/^\s*\*+\s?/, "").trim())
        .filter((line) => line !== "")
        .join("\n")

const indentOfLine = (text: string, at: number) => {
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1)
  return line.length - line.trimStart().length
}

const dedent = (props: string, by: number) =>
  props
    .split("\n")
    .map((line, index) =>
      index === 0 ? line : line.slice(Math.min(by, line.length - line.trimStart().length)),
    )
    .join("\n")

// A newline ends a member's type unless the type goes on, as a union written one member per line does.
const continues = (type: string, rest: string) =>
  /(\||&|=>|:|,|\?)\s*$/.test(type) || /^\s*(\||&|=>|\?|:|\.|extends\b)/.test(rest)

const membersOf = (body: string): SlotDeclaration[] => {
  const members: SlotDeclaration[] = []
  let doc: string[] = []
  let index = 0
  while (index < body.length) {
    const char = body[index]!
    if (/\s|;|,/.test(char)) {
      // A blank line parts a comment from the member under it.
      if (char === "\n" && /^[ \t]*\n/.test(body.slice(index + 1))) doc = []
      index++
      continue
    }
    if (body.startsWith("//", index) || body.startsWith("/*", index)) {
      const end = skipLiteral(body, index)
      doc.push(commentText(body.slice(index, end)))
      index = end
      continue
    }
    const keyStart = index
    let depth = 0
    let colon = -1
    while (index < body.length) {
      const skipped = skipLiteral(body, index)
      if (skipped !== index) {
        index = skipped
        continue
      }
      const at = body[index]!
      if (opening.has(at)) depth++
      else if (closing.has(at)) depth--
      else if (at === ":" && depth === 0) {
        colon = index
        break
      } else if ((at === "\n" || at === ";") && depth === 0) break
      index++
    }
    if (colon === -1) {
      doc = []
      continue
    }
    const name = body
      .slice(keyStart, colon)
      .trim()
      .replace(/^readonly\s+/, "")
      .replace(/\?$/, "")
      .replace(/^(["'])(.*)\1$/, "$2")
    index = colon + 1
    const typeStart = index
    let typeEnd = body.length
    depth = 0
    while (index < body.length) {
      if (depth === 0 && body.startsWith("//", index)) {
        typeEnd = index
        index = skipLiteral(body, index)
        break
      }
      const skipped = skipLiteral(body, index)
      if (skipped !== index) {
        index = skipped
        continue
      }
      const at = body[index]!
      if (opening.has(at) || at === "<") depth++
      else if (closing.has(at) || (at === ">" && body[index - 1] !== "=")) depth--
      else if (depth === 0 && (at === ";" || at === ",")) {
        typeEnd = index
        break
      } else if (
        depth === 0 &&
        at === "\n" &&
        !continues(body.slice(typeStart, index), body.slice(index + 1))
      ) {
        typeEnd = index
        break
      }
      index++
    }
    members.push({
      name,
      props: dedent(body.slice(typeStart, typeEnd).trim(), indentOfLine(body, keyStart)),
      doc: doc.length === 0 ? null : doc.join("\n"),
    })
    doc = []
  }
  return members
}

// The slots `@ivin/plugin-api/ui` declares itself.
export const nativeSlotDeclarations = (uiSource: string): SlotDeclaration[] => {
  const body = bodyAfter(uiSource, /export\s+interface\s+SlotProps\s*\{/g)
  return body === null ? [] : membersOf(body)
}

// The slots a plugin's source adds to `SlotProps` with `declare module "@ivin/plugin-api/ui"`.
export const pluginSlotDeclarations = (source: string): SlotDeclaration[] => {
  const declarations: SlotDeclaration[] = []
  for (const match of source.matchAll(/declare\s+module\s+(["'])@ivin\/plugin-api\/ui\1\s*\{/g)) {
    const open = match.index + match[0].length - 1
    const close = closingBrace(source, open)
    if (close === -1) continue
    const body = bodyAfter(source.slice(open + 1, close), /interface\s+SlotProps\s*\{/g)
    if (body !== null) declarations.push(...membersOf(body))
  }
  return declarations
}
