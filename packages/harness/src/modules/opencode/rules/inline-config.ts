// OpenCode merges OPENCODE_CONFIG_CONTENT over the user's config files; ivin adds to the value it inherits.
export const CONFIG_VARIABLE = "OPENCODE_CONFIG_CONTENT"

type Config = Record<string, unknown>

const isRecord = (value: unknown): value is Config =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export const parseInlineConfig = (text: string | undefined): Config => {
  if (text === undefined || text.trim() === "") return {}
  try {
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export const recordAt = (config: Config, key: string): Config => {
  const value = config[key]
  return isRecord(value) ? value : {}
}
