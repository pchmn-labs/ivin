// tsgo lists " " among its trigger characters, which would ask on every space.
const IGNORED_TRIGGERS = new Set([" "])

export const isTriggerCharacter = (
  character: string,
  triggers: ReadonlyArray<string> | undefined,
): boolean => !IGNORED_TRIGGERS.has(character) && (triggers?.includes(character) ?? false)

// TypeScript's `sortText` groups: 11 locals and members, 15 globals, 16 auto-imports.
export const AUTO_IMPORT_GROUP = "16"

export const isAutoImport = (sortText: string | undefined): boolean =>
  sortText?.startsWith(AUTO_IMPORT_GROUP) ?? false

export const completionBoost = (sortText: string | undefined): number => {
  const group = sortText?.slice(0, 2)
  if (group === "11") return 2
  if (group === "15") return 1
  return 0
}

export interface LspTextEdit {
  readonly range: {
    readonly start: { readonly line: number; readonly character: number }
    readonly end: { readonly line: number; readonly character: number }
  }
  readonly newText: string
}

export interface EditSpan {
  readonly from: number
  readonly to: number
  readonly insert: string
}

// An edit that reaches the word being completed would move under it, so it is left out.
export const importEdits = (
  edits: ReadonlyArray<LspTextEdit> | undefined,
  offsetOf: (position: LspTextEdit["range"]["start"]) => number | null,
  completionFrom: number,
): ReadonlyArray<EditSpan> =>
  (edits ?? []).flatMap((edit) => {
    const from = offsetOf(edit.range.start)
    const to = offsetOf(edit.range.end)
    return from === null || to === null || to > completionFrom
      ? []
      : [{ from, to, insert: edit.newText }]
  })
