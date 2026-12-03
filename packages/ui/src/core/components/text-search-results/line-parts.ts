export interface Token {
  readonly from: number
  readonly to: number
  readonly className: string
}

export interface LinePart {
  readonly text: string
  readonly className: string | null
  readonly match: boolean
}

// Cuts a line where a syntax token or a match starts or ends, so each part has one colour and is
// wholly inside or outside a match.
export const lineParts = (
  text: string,
  tokens: ReadonlyArray<Token>,
  matches: ReadonlyArray<readonly [number, number]>,
): ReadonlyArray<LinePart> => {
  const edges = new Set([0, text.length])
  for (const token of tokens) edges.add(token.from).add(token.to)
  for (const [start, end] of matches) edges.add(start).add(end)
  const sorted = [...edges].filter((edge) => edge <= text.length).sort((a, b) => a - b)
  const parts: LinePart[] = []
  for (let index = 0; index + 1 < sorted.length; index++) {
    const from = sorted[index]!
    const to = sorted[index + 1]!
    if (from === to) continue
    parts.push({
      text: text.slice(from, to),
      className: tokens.find((token) => token.from <= from && token.to >= to)?.className ?? null,
      match: matches.some(([start, end]) => start <= from && end >= to),
    })
  }
  return parts
}

// A zero-width match, such as `^`, leaves no range but counts its line, as the server does.
export const matchesOn = (line: { readonly matches: ReadonlyArray<unknown> }) =>
  Math.max(line.matches.length, 1)
