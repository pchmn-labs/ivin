import type { Terminal } from "@ivin/contracts/terminal"

export const sameTerminal = (a: Terminal, b: Terminal): boolean =>
  a.title === b.title &&
  a.renamed === b.renamed &&
  a.busy === b.busy &&
  a.folder === b.folder &&
  JSON.stringify(a.state) === JSON.stringify(b.state)

// Keeps the previous object of each unchanged terminal, so what reads one re-renders only when it changes.
export const keepUnchanged = (
  previous: ReadonlyArray<Terminal>,
  next: ReadonlyArray<Terminal>,
): ReadonlyArray<Terminal> =>
  next.map((terminal) => {
    const before = previous.find((candidate) => candidate.id === terminal.id)
    return before !== undefined && sameTerminal(before, terminal) ? before : terminal
  })
