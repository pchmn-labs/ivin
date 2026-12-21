const REQUEST = /<USER_REQUEST>\n([\s\S]*?)\n<\/USER_REQUEST>/
const COMPACT_COMMAND = /^\/compact(\s|$)/

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

const stepOf = (line: string): Record<string, unknown> => {
  try {
    return record(JSON.parse(line))
  } catch {
    return {}
  }
}

const tokens = (value: unknown) => (typeof value === "number" ? value : 0)

export interface OwnCompaction {
  // The size of the history it summarised.
  readonly beforeTokens: number
}

// Reads a session's transcript steps in order, and answers each compaction the agent made on its own.
export const ownCompactions = () => {
  // A `/compact` the user sent, whose checkpoint the model has not answered before.
  let asked = false
  return (line: string): OwnCompaction | null => {
    const step = stepOf(line)
    switch (step["type"]) {
      case "USER_INPUT": {
        const request = REQUEST.exec(typeof step["content"] === "string" ? step["content"] : "")
        asked = COMPACT_COMMAND.test(request?.[1]?.trim() ?? "")
        return null
      }
      case "PLANNER_RESPONSE":
        asked = false
        return null
      case "CHECKPOINT": {
        if (asked) {
          asked = false
          return null
        }
        return { beforeTokens: tokens(step["input_tokens"]) + tokens(step["cache_read_tokens"]) }
      }
      default:
        return null
    }
  }
}
