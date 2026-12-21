import { SessionInspection } from "@ivin/contracts/session"
import { transcriptEventTypes, transcriptItemTypes } from "@ivin/contracts/transcript"
import { Effect, Schema } from "effect"
import { type Command, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { sessionNotFound, stringOf } from "./session-annotation.ts"

type Inspection = typeof SessionInspection.Encoded

const argumentsOf = ({ positionals, values, env }: Input) => {
  // An empty IVIN_SESSION_ID counts as unset.
  const sessionId = positionals[0]?.trim() || env["IVIN_SESSION_ID"] || null
  if (sessionId === null) {
    return new UsageError({ message: "ivin session inspect needs a session id outside a session." })
  }
  if (values["events"] === true && values["items"] === true) {
    return new UsageError({ message: "--events and --items cannot be given together." })
  }
  const read = values["events"] === true ? "events" : values["items"] === true ? "items" : undefined
  const type = stringOf(values["type"]) ?? undefined
  if (type !== undefined && read === undefined) {
    return new UsageError({ message: "--type goes with --events or --items." })
  }
  const types: readonly string[] = read === "items" ? transcriptItemTypes : transcriptEventTypes
  if (type !== undefined && !types.includes(type)) {
    return new UsageError({
      message: `--type takes one of the ${read} types: ${types.join(", ")}.`,
    })
  }
  return { sessionId, read, type } as const
}

const at = (millis: number) => new Date(millis).toISOString()

const summaryLines = ({ session, recording, providerFiles }: Inspection) => [
  `Session ${session.id}: ${session.title}`,
  `Harness: ${session.harness}, model ${session.model}, effort ${session.effort}, permission mode ${session.permissionMode}`,
  `Provider session: ${session.providerSessionId ?? "none, the agent never started"}`,
  `Project: ${session.projectPath}`,
  `Working folder: ${session.workingFolder}${session.workingFolderDeleted ? " (deleted)" : ""}`,
  `Status: ${session.status}, created ${at(session.createdAt)}, last activity ${at(session.lastActivityAt)}`,
  `Recording: ${recording ?? "none, ivin recorded nothing the agent exchanged in this session"}`,
  "Provider files:",
  ...(providerFiles.length === 0 ? ["  none found"] : providerFiles.map((path) => `  ${path}`)),
]

const entryLines = (label: string, entries: readonly unknown[], type: string | undefined) => [
  "",
  `${entries.length} ${type === undefined ? label : `${label} of type ${type}`}, one JSON object per line:`,
  ...entries.map((entry) => JSON.stringify(entry)),
]

export const sessionInspect: Command = {
  name: "session inspect",
  summary: "Print what ivin keeps of a session, to debug it",
  usage: "ivin session inspect [<session id>] [--events | --items] [--type <type>]",
  description:
    "Prints the session's harness, run options, provider session id, working folder, status and dates, the file where ivin recorded each message the harness exchanged with the agent before decoding it, and the files the agent itself keeps for the conversation. Comparing the recording with the events finds what the decoder dropped. --events adds the session's transcript events and --items its transcript items, in order, of one type with --type (tool_call, assistant_text…); an unknown type lists the valid ones. Without --type, a long session's answer can be very large. The session is the one whose agent runs the command when no id is given.",
  options: {
    events: { type: "boolean", description: "Print the session's transcript events" },
    items: { type: "boolean", description: "Print the session's transcript items" },
    type: { type: "string", value: "type", description: "Only the events or items of this type" },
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
      const { sessionId, read, type } = parsed
      const { client } = yield* Server
      const inspection = Schema.encodeSync(SessionInspection)(
        yield* client["session.inspect"]({
          sessionId,
          ...(read === undefined ? {} : { read }),
          ...(type === undefined ? {} : { type }),
        }).pipe(Effect.catchTag("SessionNotFound", () => sessionNotFound(sessionId))),
      )
      const { events, items } = inspection
      return {
        ok: true,
        text: [
          ...summaryLines(inspection),
          ...(events === null ? [] : entryLines("events", events, type)),
          ...(items === null ? [] : entryLines("items", items, type)),
        ].join("\n"),
        json: inspection,
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
