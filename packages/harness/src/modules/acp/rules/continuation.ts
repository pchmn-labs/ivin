import * as Schema from "effect/Schema"

const ListedSessions = Schema.Struct({
  sessions: Schema.Array(Schema.Struct({ sessionId: Schema.String, cwd: Schema.String })),
  nextCursor: Schema.optional(Schema.NullOr(Schema.String)),
})
const decodeListed = Schema.decodeUnknownOption(ListedSessions)

// One session/list page: the folder of `sessionId` if listed, else the cursor of the next page.
export const folderInPage = (
  page: unknown,
  sessionId: string,
): { readonly folder: string } | { readonly next: string | null } => {
  const decoded = decodeListed(page)
  if (decoded._tag === "None") return { next: null }
  const listed = decoded.value.sessions.find((session) => session.sessionId === sessionId)
  return listed ? { folder: listed.cwd } : { next: decoded.value.nextCursor ?? null }
}

const ReplayedText = Schema.Struct({
  sessionUpdate: Schema.Literals(["user_message_chunk", "agent_message_chunk"]),
  content: Schema.Struct({ type: Schema.Literal("text"), text: Schema.String }),
})
const decodeReplayed = Schema.decodeUnknownOption(ReplayedText)

const HISTORY_LIMIT = 40_000

// The user and agent text a session/load replayed, oldest first, cut from the start past the limit.
export const historyText = (updates: readonly unknown[]): string => {
  const turns: { speaker: string; text: string }[] = []
  for (const update of updates) {
    const decoded = decodeReplayed(update)
    if (decoded._tag === "None") continue
    const speaker = decoded.value.sessionUpdate === "user_message_chunk" ? "User" : "Agent"
    const last = turns.at(-1)
    if (last?.speaker === speaker) last.text += decoded.value.content.text
    else turns.push({ speaker, text: decoded.value.content.text })
  }
  const text = turns.map(({ speaker, text }) => `${speaker}: ${text.trim()}`).join("\n\n")
  return text.length > HISTORY_LIMIT ? `…${text.slice(-HISTORY_LIMIT)}` : text
}

// Sent before the first message of the conversation that replaces one the agent would not resume here.
export const continuationText = ({
  previousSessionId,
  from,
  to,
  history,
}: {
  readonly previousSessionId: string
  readonly from: string | null
  readonly to: string
  readonly history: string
}) =>
  [
    `This conversation continues your session ${previousSessionId}${from === null ? "" : `, which ran in ${from}`}.`,
    `The work now happens in ${to}: run your commands and edit files there.`,
    history === ""
      ? "Its messages could not be carried over."
      : `Its messages so far:\n\n<previous-conversation>\n${history}\n</previous-conversation>`,
  ].join("\n")
