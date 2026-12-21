import { resolve } from "node:path"
import type { Session } from "@ivin/contracts/session"
import { Effect } from "effect"
import { type Command, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { sessionNotFound, stringOf } from "./session-annotation.ts"
import { callerOf } from "./session-reach.ts"

const argumentsOf = ({ values, env }: Input) => {
  const project = stringOf(values["project"])
  const caller = callerOf(env)
  if (project === "") return new UsageError({ message: "--project needs a project folder." })
  if (project !== null && caller !== undefined) {
    return new UsageError({ message: "--project works only outside an ivin session." })
  }
  if (project === null && caller === undefined) {
    return new UsageError({ message: "--project <path> is required outside an ivin session." })
  }
  return project === null ? { caller: caller as string } : { project: resolve(project) }
}

export interface ListedSession {
  readonly id: string
  readonly title: string
  readonly branch: string | null
  readonly status: string
}

const listedOf = (session: Session): ListedSession => ({
  id: session.id,
  title: session.title,
  branch: session.branch,
  status: session.status,
})

export const sessionLines = (sessions: readonly ListedSession[]) =>
  sessions.length === 0
    ? "No other session in this project."
    : sessions
        .map(
          ({ id, title, branch, status }) =>
            `${id}  ${status}  ${branch ?? "(no branch)"}  ${title === "" ? "(untitled)" : title}`,
        )
        .join("\n")

// The sessions an agent in `sessionId` reaches.
export const listOtherSessions = (sessionId: string) =>
  Effect.gen(function* () {
    const { client } = yield* Server
    const sessions = yield* client["session.listOthers"]({ sessionId }).pipe(
      Effect.catchTag("SessionNotFound", () => sessionNotFound(sessionId)),
    )
    return sessions.map(listedOf)
  })

export const sessionList: Command = {
  name: "session list",
  summary: "List the other sessions of the project",
  usage: "ivin session list [--project <path>]",
  description:
    "Prints each session of the project that is not archived, with its id, status, branch and title. Inside a session, the project is the session's and the session itself is left out; outside one, --project names the project folder.",
  options: {
    project: {
      type: "string",
      value: "path",
      description: "The project folder, outside a session",
    },
  },
  maxArguments: 0,
  check: (input) => {
    const parsed = argumentsOf(input)
    return parsed instanceof UsageError ? parsed : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const parsed = argumentsOf(input)
      if (parsed instanceof UsageError) return yield* parsed
      const sessions =
        "caller" in parsed
          ? yield* listOtherSessions(parsed.caller)
          : (yield* (yield* Server).client["session.list"]({ projectPath: parsed.project })).map(
              listedOf,
            )
      return {
        ok: true,
        text: sessionLines(sessions),
        json: { sessions },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
