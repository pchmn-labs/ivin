import type { DiffHunks } from "./components/files.ts"
import type { ToolCallFileChange } from "./types.ts"

export interface FileChangeCall {
  readonly name: string
  readonly input: unknown
  readonly status: "running" | "done" | "error"
  readonly output: string | null
}

type DiffLine = DiffHunks[number][number]
type Hunk = DiffHunks[number]

const CONTEXT_LINES = 3
// Above this many cell comparisons the diff shows the whole old text removed, then the new one added.
const MAX_CELLS = 1_000_000
// A MultiEdit's edits share these caps, so a large batch cannot stall the server; past them, edits diff as whole replacements.
const MAX_BATCH_TEXT = 1_000_000
const MAX_BATCH_CELLS = 4_000_000

const linesOf = (text: string): string[] => {
  if (text === "") return []
  const lines = text.split("\n")
  if (lines.at(-1) === "") lines.pop()
  return lines
}

const lineCount = (text: string): number => {
  if (text === "") return 0
  let lines = 1
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) lines++
  return text.endsWith("\n") ? lines - 1 : lines
}

const trimCommon = (before: string[], after: string[]) => {
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start++
  let endBefore = before.length
  let endAfter = after.length
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--
    endAfter--
  }
  return { start, endBefore, endAfter }
}

const lcsLength = (a: readonly string[], b: readonly string[]): number => {
  const width = b.length + 1
  const lcs = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i * width + j] =
        a[i] === b[j]
          ? lcs[(i + 1) * width + j + 1]! + 1
          : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!)
  return lcs[0]!
}

const fitsBudget = (a: readonly string[], b: readonly string[], cellsLeft: number) =>
  (a.length + 1) * (b.length + 1) <= cellsLeft

const editCounts = (oldString: string, newString: string, cellsLeft = MAX_CELLS) => {
  const before = linesOf(oldString)
  const after = linesOf(newString)
  const { start, endBefore, endAfter } = trimCommon(before, after)
  const a = before.slice(start, endBefore)
  const b = after.slice(start, endAfter)
  if (!fitsBudget(a, b, cellsLeft)) return { added: b.length, removed: a.length, cellsLeft }
  const common = lcsLength(a, b)
  return {
    added: b.length - common,
    removed: a.length - common,
    cellsLeft: cellsLeft - (a.length + 1) * (b.length + 1),
  }
}

const lineDiff = (before: string[], after: string[], cellsLeft = MAX_CELLS) => {
  const { start, endBefore, endAfter } = trimCommon(before, after)
  const head = before.slice(Math.max(0, start - CONTEXT_LINES), start)
  const tail = before.slice(endBefore, endBefore + CONTEXT_LINES)
  const a = before.slice(start, endBefore)
  const b = after.slice(start, endAfter)
  const middle: DiffLine[] = []
  const fits = fitsBudget(a, b, cellsLeft)
  if (!fits) {
    for (const text of a) middle.push({ kind: "removed", text })
    for (const text of b) middle.push({ kind: "added", text })
  } else {
    // lcs[i][j]: length of the longest common run of a[i..] and b[j..].
    const width = b.length + 1
    const lcs = new Uint32Array((a.length + 1) * width)
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--)
        lcs[i * width + j] =
          a[i] === b[j]
            ? lcs[(i + 1) * width + j + 1]! + 1
            : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!)
    let i = 0
    let j = 0
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        middle.push({ kind: "context", text: a[i]! })
        i++
        j++
      } else if (
        i < a.length &&
        (j === b.length || lcs[(i + 1) * width + j]! >= lcs[i * width + j + 1]!)
      ) {
        middle.push({ kind: "removed", text: a[i]! })
        i++
      } else {
        middle.push({ kind: "added", text: b[j]! })
        j++
      }
    }
  }
  const hunk: Hunk = [
    ...head.map((text): DiffLine => ({ kind: "context", text })),
    ...middle,
    ...tail.map((text): DiffLine => ({ kind: "context", text })),
  ]
  return { hunk, cellsLeft: fits ? cellsLeft - (a.length + 1) * (b.length + 1) : cellsLeft }
}

const editHunk = (oldString: string, newString: string, cellsLeft = MAX_CELLS) =>
  lineDiff(linesOf(oldString), linesOf(newString), cellsLeft)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const editsOf = (input: Record<string, unknown>): ReadonlyArray<[string, string]> | null => {
  const { edits } = input
  if (!Array.isArray(edits)) return null
  const pairs: Array<[string, string]> = []
  for (const edit of edits) {
    if (!isRecord(edit) || typeof edit["old_string"] !== "string") return null
    if (typeof edit["new_string"] !== "string") return null
    pairs.push([edit["old_string"], edit["new_string"]])
  }
  return pairs
}

// Counts and hunks must spend the same budget in the same order, or a closed row's counts differ from its diff.
const batchCells = (edits: ReadonlyArray<[string, string]>): number => {
  let text = 0
  for (const [oldString, newString] of edits) text += oldString.length + newString.length
  return text > MAX_BATCH_TEXT ? 0 : MAX_BATCH_CELLS
}

const countsOf = (
  name: string,
  input: Record<string, unknown>,
): { readonly added: number; readonly removed: number } | null => {
  if (name === "Edit") {
    const { old_string, new_string } = input
    return typeof old_string === "string" && typeof new_string === "string"
      ? editCounts(old_string, new_string)
      : null
  }
  if (name === "MultiEdit") {
    const edits = editsOf(input)
    if (edits === null) return null
    let cells = batchCells(edits)
    let added = 0
    let removed = 0
    for (const [oldString, newString] of edits) {
      const counts = editCounts(oldString, newString, cells)
      cells = counts.cellsLeft
      added += counts.added
      removed += counts.removed
    }
    return { added, removed }
  }
  if (name === "Write") {
    const { content } = input
    return typeof content === "string" ? { added: lineCount(content), removed: 0 } : null
  }
  return null
}

const hunksOf = (name: string, input: Record<string, unknown>): DiffHunks | null => {
  if (name === "Edit") {
    const { old_string, new_string } = input
    return typeof old_string === "string" && typeof new_string === "string"
      ? [editHunk(old_string, new_string).hunk]
      : null
  }
  if (name === "MultiEdit") {
    const edits = editsOf(input)
    if (edits === null) return null
    let cells = batchCells(edits)
    return edits.map(([oldString, newString]) => {
      const diff = editHunk(oldString, newString, cells)
      cells = diff.cellsLeft
      return diff.hunk
    })
  }
  if (name === "Write") {
    const { content } = input
    return typeof content === "string"
      ? [linesOf(content).map((text): DiffLine => ({ kind: "added", text }))]
      : null
  }
  return null
}

const createdOf = (name: string, output: string | null): boolean | null => {
  if (name !== "Write" || output === null) return null
  if (/^File created successfully/i.test(output)) return true
  return /has been updated|overwritten/i.test(output) ? false : null
}

// The file and line counts of a completed Edit, MultiEdit or Write call, without building its hunks.
export const fileChangeOf = (call: FileChangeCall): ToolCallFileChange | null => {
  if (call.status !== "done" || !isRecord(call.input)) return null
  const path = call.input["file_path"]
  if (typeof path !== "string") return null
  const counts = countsOf(call.name, call.input)
  if (counts === null) return null
  return {
    path,
    added: counts.added,
    removed: counts.removed,
    created: createdOf(call.name, call.output),
  }
}

// The hunks of a completed Edit, MultiEdit or Write call; call it when its diff is shown.
export const fileChangeHunksOf = (call: FileChangeCall): DiffHunks | null => {
  if (call.status !== "done" || !isRecord(call.input)) return null
  const path = call.input["file_path"]
  if (typeof path !== "string") return null
  return hunksOf(call.name, call.input)
}
