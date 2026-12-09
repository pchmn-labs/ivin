// How to resume a conversation without the turn of prompt `promptId`, from the lines of Claude's session file.
// `as_is`: the file does not hold the prompt; `fresh`: nothing the agent said comes before it;
// `at`: resume at the last assistant line before it.
export type ResumePoint =
  | { readonly type: "as_is" }
  | { readonly type: "fresh" }
  | { readonly type: "at"; readonly messageId: string }

interface Entry {
  readonly type: unknown
  readonly parentUuid: string | null
}

const entryOf = (line: string): [string, Entry] | null => {
  if (!line.includes('"uuid"')) return null
  try {
    const parsed: unknown = JSON.parse(line)
    if (typeof parsed !== "object" || parsed === null) return null
    const { uuid, parentUuid, type } = parsed as Record<string, unknown>
    if (typeof uuid !== "string") return null
    return [uuid, { type, parentUuid: typeof parentUuid === "string" ? parentUuid : null }]
  } catch {
    return null
  }
}

export const resumePoint = (file: string, promptId: string): ResumePoint => {
  const before = new Map<string, Entry>()
  let prompt: Entry | undefined
  for (const line of file.split("\n")) {
    const entry = entryOf(line)
    if (entry === null) continue
    if (entry[0] === promptId) {
      prompt = entry[1]
      break
    }
    before.set(...entry)
  }
  if (prompt === undefined) return { type: "as_is" }
  if (![...before.values()].some((entry) => entry.type === "assistant")) return { type: "fresh" }
  let parent = prompt.parentUuid
  while (parent !== null) {
    const entry = before.get(parent)
    if (entry === undefined) break
    if (entry.type === "assistant") return { type: "at", messageId: parent }
    parent = entry.parentUuid
  }
  // A chain cut before any assistant line, as a compaction leaves it: keeping the prompt beats losing the conversation.
  return { type: "as_is" }
}
