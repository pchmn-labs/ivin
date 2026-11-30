import type { Terminal } from "@ivin/contracts/terminal"

export const exitMessage = (state: Terminal["state"]): string | null => {
  if (state._tag === "failed") return `Your shell ${state.shell} could not start in this folder.`
  if (state._tag === "exited")
    return state.code === null || state.code === 0
      ? "The shell exited."
      : `The shell exited with code ${state.code}.`
  return null
}

export const matchesText = (query: string, matches: { index: number; count: number } | null) => {
  if (query === "") return ""
  if (matches === null || matches.count === 0) return "No results"
  return matches.index < 0 ? `${matches.count} results` : `${matches.index + 1} of ${matches.count}`
}
