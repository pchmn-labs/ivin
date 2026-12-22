export interface RankedFile {
  readonly path: string
  // Positions in the file's name of the query's letters; null when they only match across the path.
  readonly nameMatch: ReadonlyArray<number> | null
}

// Built once per listing; `rankFiles` keeps the last query's matches in it.
export interface FileIndex {
  readonly paths: ReadonlyArray<string>
  readonly lower: ReadonlyArray<string>
  readonly nameStarts: ReadonlyArray<number>
  sorted: ReadonlyArray<string> | null
  last: { readonly letters: string; readonly matches: ReadonlyArray<number> } | null
}

export const indexFiles = (paths: ReadonlyArray<string>): FileIndex => ({
  paths,
  lower: paths.map((path) => path.toLowerCase()),
  nameStarts: paths.map((path) => path.lastIndexOf("/") + 1),
  sorted: null,
  last: null,
})

// `text` and `chars` are lower case. The positions of the query's characters in `text`, in order, each as early as it can be; null if one is missing.
const lettersIn = (
  text: string,
  chars: ReadonlyArray<string>,
  startIndex: number,
  from = 0,
): Array<number> | null => {
  const found: Array<number> = []
  for (let i = startIndex; i < chars.length; i++) {
    const ch = chars[i]!
    const at = text.indexOf(ch, from)
    if (at === -1) return null
    found.push(at)
    from = at + ch.length
  }
  return found
}

const hasLetters = (text: string, chars: ReadonlyArray<string>) => {
  let from = 0
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!
    const at = text.indexOf(ch, from)
    if (at === -1) return false
    from = at + ch.length
  }
  return true
}

// The tightest run of the query's characters: try each place its first character appears.
const tightest = (text: string, chars: ReadonlyArray<string>): Array<number> | null => {
  const first = chars[0]
  if (first === undefined) return []
  let best: Array<number> | null = null
  let bestSpread = Infinity
  for (
    let start = text.indexOf(first);
    start !== -1;
    start = text.indexOf(first, start + first.length)
  ) {
    const tail = lettersIn(text, chars, 1, start + first.length)
    if (tail === null) break
    const last = tail.length > 0 ? tail[tail.length - 1]! : start
    const span = last - start
    if (span < bestSpread) {
      bestSpread = span
      best = [start, ...tail]
    }
  }
  return best
}

const spread = (found: ReadonlyArray<number>) => (found.at(-1) ?? 0) - (found[0] ?? 0)

// A tighter run first, then one nearer the name's start.
const nameScore = (spreadOf: number, start: number) => spreadOf * 1000 + start

// Above any name match's score, so a match across the path always ranks after.
const PATH_MATCH = 1_000_000

interface Scored extends RankedFile {
  readonly score: number
}

const beforeScore = (score: number, path: string, b: Scored) =>
  score - b.score || path.length - b.path.length || (path < b.path ? -1 : 1)

const before = (a: Scored, b: Scored) => beforeScore(a.score, a.path, b)

export const rankFiles = (
  index: FileIndex,
  query: string,
  limit: number,
): ReadonlyArray<RankedFile> => {
  const letters = query.replaceAll(/\s/g, "").toLowerCase()
  if (letters === "") {
    index.sorted ??= [...index.paths].sort()
    return index.sorted.slice(0, limit).map((path) => ({ path, nameMatch: null }))
  }
  const chars = Array.from(letters)
  // Every letter of a longer query is in the files the shorter one matched.
  const last = index.last
  const previous = last !== null && letters.startsWith(last.letters) ? last.matches : null
  const paths = index.paths
  const lowers = index.lower
  const nameStarts = index.nameStarts
  const count = previous !== null ? previous.length : paths.length
  const matches: Array<number> = []
  const best: Array<Scored> = []
  let worst: Scored | undefined
  // No match is tighter than the letters side by side at the name's start.
  const floor = nameScore(chars.length - 1, 0)
  for (let i = 0; i < count; i++) {
    const at = previous !== null ? previous[i]! : i
    const lower = lowers[at] ?? ""
    if (!hasLetters(lower, chars)) continue
    matches.push(at)
    const path = paths[at] ?? ""
    if (worst !== undefined && beforeScore(floor, path, worst) >= 0) continue
    const nameStart = nameStarts[at] ?? 0
    const nameMatch = tightest(lower.slice(nameStart), chars)
    const scored: Scored =
      nameMatch !== null
        ? { path, nameMatch, score: nameScore(spread(nameMatch), nameMatch[0] ?? 0) }
        : { path, nameMatch: null, score: PATH_MATCH + spread(tightest(lower, chars) ?? []) }
    if (worst !== undefined && before(scored, worst) >= 0) continue
    let place = best.length
    while (place > 0 && before(scored, best[place - 1]!) < 0) place--
    best.splice(place, 0, scored)
    if (best.length > limit) best.pop()
    if (best.length === limit) worst = best[limit - 1]
  }
  index.last = { letters, matches }
  return best.map(({ path, nameMatch }) => ({ path, nameMatch }))
}

export interface RankedName<T> {
  readonly item: T
  // Positions in the name of the query's letters.
  readonly match: ReadonlyArray<number>
}

// Ranks names as `rankFiles` ranks file names; `items` in their order when the query is empty.
export const rankNames = <T>(
  items: ReadonlyArray<T>,
  nameOf: (item: T) => string,
  query: string,
): ReadonlyArray<RankedName<T>> => {
  const letters = query.replaceAll(/\s/g, "").toLowerCase()
  if (letters === "") return items.map((item) => ({ item, match: [] }))
  const chars = Array.from(letters)
  const scored: Array<RankedName<T> & { readonly score: number; readonly length: number }> = []
  for (const item of items) {
    const name = nameOf(item)
    const match = tightest(name.toLowerCase(), chars)
    if (match === null) continue
    scored.push({
      item,
      match,
      score: nameScore(spread(match), match[0] ?? 0),
      length: name.length,
    })
  }
  // A stable sort keeps the given order between names that rank the same.
  return scored
    .sort((a, b) => a.score - b.score || a.length - b.length)
    .map(({ item, match }) => ({ item, match }))
}
