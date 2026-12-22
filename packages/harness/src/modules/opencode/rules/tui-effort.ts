// OpenCode's value for the effort its provider picks.
const DEFAULT_EFFORT = "default"

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined

const tuiEffort = (tuiState: string, model: string): string | null => {
  let parsed: unknown
  try {
    parsed = JSON.parse(tuiState)
  } catch {
    return null
  }
  const effort = field(field(parsed, "variant"), model)
  return typeof effort === "string" ? effort : null
}

// An effort the user picked wins; Default runs on the one the TUI's model.json keeps for the model, if any.
export const sessionEffort = (effort: string, tuiState: string | null, model: string): string =>
  (effort === "" || effort === DEFAULT_EFFORT) && tuiState !== null
    ? (tuiEffort(tuiState, model) ?? effort)
    : effort
