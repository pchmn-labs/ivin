import type { DiffHunks } from "./components.ts"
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

const linesOf = (text: string): string[] => {
  if (text === "") return []
  const lines = text.split("\n")
  if (lines.at(-1) === "") lines.pop()
  return lines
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

const editCounts = (oldString: string, newString: string) => {
  const before = linesOf(oldString)
  const after = linesOf(newString)
  const { start, endBefore, endAfter } = trimCommon(before, after)
  const a = before.slice(start, endBefore)
  const b = after.slice(start, endAfter)
  if ((a.length + 1) * (b.length + 1) > MAX_CELLS) return { added: b.length, removed: a.length }
  const common = lcsLength(a, b)
  return { added: b.length - common, removed: a.length - common }
}

const lineDiff = (before: string[], after: string[]): DiffLine[] => {
  const { start, endBefore, endAfter } = trimCommon(before, after)
  const head = before.slice(Math.max(0, start - CONTEXT_LINES), start)
  const tail = before.slice(endBefore, endBefore + CONTEXT_LINES)
  const a = before.slice(start, endBefore)
  const b = after.slice(start, endAfter)
  const middle: DiffLine[] = []
  if ((a.length + 1) * (b.length + 1) > MAX_CELLS) {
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
  return [
    ...head.map((text): DiffLine => ({ kind: "context", text })),
    ...middle,
    ...tail.map((text): DiffLine => ({ kind: "context", text })),
  ]
}

const editHunk = (oldString: string, newString: string): Hunk =>
  lineDiff(linesOf(oldString), linesOf(newString))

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
    return edits.reduce(
      (sum, [oldString, newString]) => {
        const counts = editCounts(oldString, newString)
        return { added: sum.added + counts.added, removed: sum.removed + counts.removed }
      },
      { added: 0, removed: 0 },
    )
  }
  if (name === "Write") {
    const { content } = input
    return typeof content === "string" ? { added: linesOf(content).length, removed: 0 } : null
  }
  return null
}

const hunksOf = (name: string, input: Record<string, unknown>): DiffHunks | null => {
  if (name === "Edit") {
    const { old_string, new_string } = input
    return typeof old_string === "string" && typeof new_string === "string"
      ? [editHunk(old_string, new_string)]
      : null
  }
  if (name === "MultiEdit") {
    const edits = editsOf(input)
    return edits === null
      ? null
      : edits.map(([oldString, newString]) => editHunk(oldString, newString))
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
