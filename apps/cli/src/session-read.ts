import type { MessageSender, TranscriptItem } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { type Command, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { sessionNotFound, stringOf } from "./session-annotation.ts"
import { callerOf, sessionOutOfReach } from "./session-reach.ts"

type Message = Extract<TranscriptItem, { type: "message" }>

export const DEFAULT_LIMIT = 20

export const limitOf = (value: unknown) => {
  if (value === undefined || value === null) return DEFAULT_LIMIT
  const limit = typeof value === "number" ? value : Number(value)
  return Number.isInteger(limit) && limit > 0
    ? limit
    : new UsageError({ message: "--limit must be a whole number above 0." })
}

const argumentsOf = ({ positionals, values }: Input) => {
  const sessionId = positionals[0]?.trim() ?? ""
  if (sessionId === "") return new UsageError({ message: "ivin session read needs a session id." })
  const limit = limitOf(stringOf(values["limit"]))
  if (limit instanceof UsageError) return limit
  return { sessionId, limit }
}

const senderOf = (sender: MessageSender | undefined) =>
  sender === undefined
    ? "the user"
    : sender._tag === "session"
      ? `the session "${sender.title}" (${sender.sessionId})`
      : sender._tag === "plugin"
        ? `the plugin ${sender.pluginId}`
        : `the mini-app ${sender.name}`

export const messageLines = (messages: readonly Message[]) =>
  messages.length === 0
    ? "The session has no message yet."
    : messages
        .map(({ role, sender, text }) =>
          role === "user" ? `--- From ${senderOf(sender)}:\n${text}` : `--- The agent:\n${text}`,
        )
        .join("\n\n")

export const readMessages = (sessionId: string, fromSessionId: string | undefined, limit: number) =>
  Effect.gen(function* () {
    const { client } = yield* Server
    return yield* client["session.readMessages"]({
      sessionId,
      limit,
      ...(fromSessionId === undefined ? {} : { fromSessionId }),
    }).pipe(
      Effect.catchTags({
        SessionNotFound: (error) => sessionNotFound(error.sessionId),
        SessionOutOfReach: (error) => sessionOutOfReach(error.sessionId, error.reason),
      }),
    )
  })

export const sessionRead: Command = {
  name: "session read",
  summary: "Print the last messages of a session",
  usage: "ivin session read <session id> [--limit <n>]",
  description: `Prints the session's last user and agent messages, ${DEFAULT_LIMIT} unless --limit says otherwise, oldest first, each with who wrote it. Inside a session, only the other sessions of its project can be read.`,
  options: {
    limit: {
      type: "string",
      value: "n",
      description: `How many messages (default ${DEFAULT_LIMIT})`,
    },
  },
  maxArguments: 1,
  check: (input) => {
    const parsed = argumentsOf(input)
    return parsed instanceof UsageError ? parsed : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const parsed = argumentsOf(input)
      if (parsed instanceof UsageError) return yield* parsed
      const messages = yield* readMessages(parsed.sessionId, callerOf(input.env), parsed.limit)
      return {
        ok: true,
        text: messageLines(messages),
        json: {
          messages: messages.map(({ role, sender, text }) => ({
            role,
            sender: sender ?? null,
            text,
          })),
        },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
