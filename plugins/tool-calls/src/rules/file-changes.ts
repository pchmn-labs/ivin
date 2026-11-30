export interface DiffLine {
  readonly kind: "added" | "removed" | "context"
  readonly text: string
}

// A hunk is one edited string; a MultiEdit has one per edit.
export type Hunk = ReadonlyArray<DiffLine>

export interface FileChange {
  readonly path: string
  readonly hunks: ReadonlyArray<Hunk>
  readonly added: number
  readonly removed: number
  // Null when the tool's output does not say whether the file existed.
  readonly created: boolean | null
}

interface CallLike {
  readonly name: string
  readonly input: unknown
  readonly status: "running" | "done" | "error"
  readonly output: string | null
}

const CONTEXT_LINES = 3
// Above this many cell comparisons the diff shows the whole old text removed, then the new one added.
const MAX_CELLS = 4_000_000

const linesOf = (text: string): string[] => {
  if (text === "") return []
  const lines = text.split("\n")
  if (lines.at(-1) === "") lines.pop()
  return lines
}

const lineDiff = (before: string[], after: string[]): DiffLine[] => {
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start++
  let endBefore = before.length
  let endAfter = after.length
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--
    endAfter--
  }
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

const count = (hunks: ReadonlyArray<Hunk>, kind: DiffLine["kind"]) =>
  hunks.reduce((sum, hunk) => sum + hunk.filter((line) => line.kind === kind).length, 0)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const hunksOf = (name: string, input: Record<string, unknown>): ReadonlyArray<Hunk> | null => {
  if (name === "Edit") {
    const { old_string, new_string } = input
    return typeof old_string === "string" && typeof new_string === "string"
      ? [editHunk(old_string, new_string)]
      : null
  }
  if (name === "MultiEdit") {
    const { edits } = input
    if (!Array.isArray(edits)) return null
    const hunks: Hunk[] = []
    for (const edit of edits) {
      if (!isRecord(edit) || typeof edit["old_string"] !== "string") return null
      if (typeof edit["new_string"] !== "string") return null
      hunks.push(editHunk(edit["old_string"], edit["new_string"]))
    }
    return hunks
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

// What a call that succeeded changed in its file; null for any other call, or one that failed.
export const fileChangeOf = (call: CallLike): FileChange | null => {
  if (call.status !== "done" || !isRecord(call.input)) return null
  const path = call.input["file_path"]
  if (typeof path !== "string") return null
  const hunks = hunksOf(call.name, call.input)
  if (hunks === null) return null
  return {
    path,
    hunks,
    added: count(hunks, "added"),
    removed: count(hunks, "removed"),
    created: createdOf(call.name, call.output),
  }
}

// One entry per file, in the order the turn first changed them, with the counts summed.
export const turnChanges = (calls: ReadonlyArray<CallLike>): FileChange[] => {
  const files = new Map<string, FileChange>()
  for (const call of calls) {
    const change = fileChangeOf(call)
    if (change === null) continue
    const known = files.get(change.path)
    files.set(
      change.path,
      known === undefined
        ? change
        : {
            path: change.path,
            hunks: [...known.hunks, ...change.hunks],
            added: known.added + change.added,
            removed: known.removed + change.removed,
            created: known.created,
          },
    )
  }
  return [...files.values()]
}

export const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1)

export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")))
