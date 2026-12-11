import {
  applyEdits,
  format,
  type FormattingOptions,
  modify,
  type JSONPath,
  type ModificationOptions,
  parseTree,
  type Node,
  type ParseError,
  printParseErrorCode,
} from "jsonc-parser/lib/esm/main.js" // Its default UMD build breaks once bundled.

export type JsoncParseError = {
  readonly code: string
  readonly line: number
  readonly column: number
}

const indentOf = (text: string): Pick<FormattingOptions, "insertSpaces" | "tabSize"> => {
  const indent = /^[ \t]+(?=\S)/m.exec(text)?.[0]
  if (indent === undefined) return { insertSpaces: true, tabSize: 2 }
  return indent.startsWith("\t")
    ? { insertSpaces: false, tabSize: 1 }
    : { insertSpaces: true, tabSize: indent.length }
}

const lineAndColumn = (text: string, offset: number) => {
  const before = text.slice(0, offset).split("\n")
  return { line: before.length, column: before.at(-1)!.length + 1 }
}

export const parseJsoncTree = (
  text: string,
):
  | { readonly ok: true; readonly root: Node | undefined }
  | { readonly ok: false; readonly parseError: JsoncParseError } => {
  const errors: ParseError[] = []
  const root = parseTree(text, errors, { allowTrailingComma: true })
  const [error] = errors
  if (error === undefined) return { ok: true, root }
  return {
    ok: false,
    parseError: { code: printParseErrorCode(error.error), ...lineAndColumn(text, error.offset) },
  }
}

// Changes the value at `at` in place (undefined removes it), so the rest of the text stays byte for byte as it was.
export const withJsoncEdit = (
  text: string,
  at: JSONPath,
  value: unknown,
  options: Pick<ModificationOptions, "isArrayInsertion"> = {},
) => {
  const [edit] = modify(text, at, value, options)
  if (edit === undefined) return text
  const edited = applyEdits(text, [edit])
  if (edit.content === "") return edited
  let start = edit.offset
  let end = start + edit.content.length
  // An insertion also takes the whitespace around it, so that it gets lines of its own.
  if (edit.length === 0) {
    while (start > 0 && /\s/.test(edited[start - 1]!)) start--
    while (end < edited.length && /\s/.test(edited[end]!)) end++
  }
  const eol = text.includes("\r\n") ? "\r\n" : "\n"
  const from = Math.max(start - 1, 0)
  const formatting = format(
    edited,
    { offset: from, length: end + 1 - from },
    { ...indentOf(text), eol, keepLines: false },
  )
  // jsonc-parser formats whole lines, so it would also reformat the neighbours of the edit.
  const own = formatting.filter(({ offset, length }) => offset >= start && offset + length <= end)
  return applyEdits(edited, own)
}
