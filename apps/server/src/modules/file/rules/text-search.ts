import type { TextSearchFile, TextSearchLine, TextSearchProgress } from "@ivin/contracts/file"
import type { GrepMatch } from "../../worktree/rules/grep-output.ts"

// The part of a long line shown: from a little before its first match.
const PREVIEW_LENGTH = 300
const BEFORE_MATCH = 40

// A glob with no `/` matches a name at any depth; one with a `/` starts at the working folder.
// Either also matches what is inside a folder it names. In a repository of a working folder of
// several, `repository` is its name, which a glob with a `/` starts with; null otherwise.
const globsOf = (glob: string, repository: string | null): ReadonlyArray<string> => {
  let pattern = glob
    .trim()
    .replace(/^\.?\//, "")
    .replace(/\/+$/, "")
  if (pattern === "") return []
  if (pattern.includes("/") && !pattern.startsWith("**/")) {
    if (repository !== null) {
      if (!pattern.startsWith(`${repository}/`)) return []
      pattern = pattern.slice(repository.length + 1)
    }
  } else if (!pattern.startsWith("**/")) pattern = `**/${pattern}`
  return [pattern, `${pattern}/**`]
}

// Null when no file of the repository can match the included globs.
export const searchPathspecs = (
  include: ReadonlyArray<string>,
  exclude: ReadonlyArray<string>,
  repository: string | null,
): ReadonlyArray<string> | null => {
  const given = include.filter((glob) => glob.trim() !== "")
  const included = given.flatMap((glob) => globsOf(glob, repository))
  if (given.length > 0 && included.length === 0) return null
  return [
    ...included.map((glob) => `:(glob)${glob}`),
    ...exclude.flatMap((glob) => globsOf(glob, repository)).map((glob) => `:(exclude,glob)${glob}`),
  ]
}

export const previewLine = (match: GrepMatch): TextSearchLine => {
  const first = match.matches[0]?.[0] ?? 0
  const offset =
    match.text.length <= PREVIEW_LENGTH || first < BEFORE_MATCH ? 0 : first - BEFORE_MATCH
  const text = match.text.slice(offset, offset + PREVIEW_LENGTH)
  return {
    line: match.line,
    text,
    offset,
    matches: match.matches
      .map(([start, end]) => [start - offset, Math.min(end - offset, text.length)] as const)
      .filter(([start, end]) => start < end),
  }
}

export interface Collected {
  readonly count: number
  readonly open: TextSearchFile | null
  readonly limited: boolean
}

export const NOTHING_COLLECTED: Collected = { count: 0, open: null, limited: false }

// Adds a batch of matching lines, in git's order, to the files found. The files a batch completes
// come out; at `limit` matches, the last line's extra matches are dropped and the search is done.
export const collectMatches = (
  collected: Collected,
  batch: ReadonlyArray<GrepMatch>,
  limit: number,
): readonly [Collected, ReadonlyArray<TextSearchProgress>] => {
  const files: TextSearchFile[] = []
  let { count, open } = collected
  for (const found of batch) {
    const room = limit - count
    const match =
      found.matches.length > room ? { ...found, matches: found.matches.slice(0, room) } : found
    if (open !== null && open.path !== match.path) {
      files.push(open)
      open = null
    }
    const line = previewLine(match)
    open = { path: match.path, lines: [...(open?.lines ?? []), line] }
    count += Math.max(match.matches.length, 1)
    if (count >= limit) {
      files.push(open)
      return [
        { count, open: null, limited: true },
        [
          { kind: "files", files },
          { kind: "done", limited: true },
        ],
      ]
    }
  }
  return [{ count, open, limited: false }, files.length > 0 ? [{ kind: "files", files }] : []]
}

export const finishCollecting = (collected: Collected): ReadonlyArray<TextSearchProgress> =>
  collected.limited
    ? []
    : [
        ...(collected.open === null ? [] : [{ kind: "files" as const, files: [collected.open] }]),
        { kind: "done", limited: false },
      ]
