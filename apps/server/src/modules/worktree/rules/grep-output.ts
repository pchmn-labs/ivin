// `matches`: each match's start and end in `text`.
export interface GrepMatch {
  readonly path: string
  readonly line: number
  readonly text: string
  readonly matches: ReadonlyArray<readonly [number, number]>
}

// The colour `git grep --color=always` wraps each match in, set so that nothing else is coloured.
export const MATCH_COLOR = "bold italic strike"
const MATCH_START = "\x1b[1;3;9m"
const MATCH_END = "\x1b[m"

// One line of `git grep -n --null --color=always`: `path\0line\0text`. Null for anything else.
export const parseGrepLine = (record: string): GrepMatch | null => {
  const pathEnd = record.indexOf("\0")
  const lineEnd = pathEnd === -1 ? -1 : record.indexOf("\0", pathEnd + 1)
  if (lineEnd === -1) return null
  const line = Number(record.slice(pathEnd + 1, lineEnd))
  if (!Number.isInteger(line)) return null
  let text = ""
  const matches: Array<readonly [number, number]> = []
  let at = lineEnd + 1
  while (at < record.length) {
    const start = record.indexOf(MATCH_START, at)
    const end = start === -1 ? -1 : record.indexOf(MATCH_END, start + MATCH_START.length)
    if (end === -1) {
      text += record.slice(at)
      break
    }
    text += record.slice(at, start)
    const match = record.slice(start + MATCH_START.length, end)
    if (match !== "") matches.push([text.length, text.length + match.length])
    text += match
    at = end + MATCH_END.length
  }
  return { path: record.slice(0, pathEnd), line, text, matches }
}

// `git grep` reports a pattern it cannot compile this way, for every pattern syntax.
export const isInvalidPattern = (message: string) => message.startsWith("fatal: -e option, ")

export const lacksPerlRegex = (message: string) => message.includes("Perl-compatible")
