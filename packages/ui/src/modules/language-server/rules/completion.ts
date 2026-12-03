const IGNORED_TRIGGERS = new Set([" "])

export const isTriggerCharacter = (
  character: string,
  triggers: ReadonlyArray<string> | undefined,
): boolean => !IGNORED_TRIGGERS.has(character) && (triggers?.includes(character) ?? false)

const IDENTIFIER_CHARACTER = "[\\w$]"
export const isIdentifierCharacter = (character: string): boolean =>
  new RegExp(`^${IDENTIFIER_CHARACTER}$`).test(character)
export const identifierBefore = (text: string): string =>
  new RegExp(`${IDENTIFIER_CHARACTER}*$`).exec(text)?.[0] ?? ""
export const IDENTIFIER = new RegExp(`^${IDENTIFIER_CHARACTER}*$`)

// TypeScript's `sortText` starts with its group: 11 locals and members, 15 globals, 16 auto-imports.
const GROUP_BOOSTS: Readonly<Record<string, number>> = { "11": 2, "15": 1 }
const AUTO_IMPORT_GROUP = "16"

const groupOf = (sortText: string | undefined) => sortText?.slice(0, 2) ?? ""

export const isAutoImport = (sortText: string | undefined): boolean =>
  groupOf(sortText) === AUTO_IMPORT_GROUP

export const completionBoost = (sortText: string | undefined): number =>
  GROUP_BOOSTS[groupOf(sortText)] ?? 0

export interface LspPosition {
  readonly line: number
  readonly character: number
}

export interface LspTextEdit {
  readonly range: { readonly start: LspPosition; readonly end: LspPosition }
  readonly newText: string
}

export interface EditSpan {
  readonly from: number
  readonly to: number
  readonly insert: string
}

export const importEdits = (
  edits: ReadonlyArray<LspTextEdit> | undefined,
  offsetOf: (position: LspPosition) => number | null,
  completionFrom: number,
): ReadonlyArray<EditSpan> =>
  (edits ?? []).flatMap((edit) => {
    const from = offsetOf(edit.range.start)
    const to = offsetOf(edit.range.end)
    return from === null || to === null || to > completionFrom
      ? []
      : [{ from, to, insert: edit.newText }]
  })
