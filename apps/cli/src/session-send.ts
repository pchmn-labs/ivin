import type { WorktreeFailure, WorktreeNotCreated } from "@ivin/contracts/session"
import { Effect } from "effect"
import { CommandFailed, type Command, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { sessionNotFound } from "./session-annotation.ts"
import { callerOf, sessionOutOfReach } from "./session-reach.ts"

export const sendArgumentsOf = (sessionId: string | undefined, text: string | undefined) => {
  if (sessionId === undefined || sessionId.trim() === "") {
    return new UsageError({ message: "ivin session send needs a session id." })
  }
  if (text === undefined || text.trim() === "") {
    return new UsageError({ message: "ivin session send needs the text of the message." })
  }
  return { sessionId: sessionId.trim(), text }
}

export const failed = (reason: string, message: string) =>
  Effect.fail(new CommandFailed({ reason, message }))

const worktreeFailures: Record<WorktreeFailure, string> = {
  git: "git failed",
  fetch_timed_out: "fetching origin took too long",
  no_default_branch: "origin has no default branch to start from",
  not_a_worktree: "the folder is no longer one of the project's worktrees",
  not_a_project_folder: "the folder is no longer one of the workspace's project folders",
}

export const sendFailures = {
  WorktreeNotCreated: ({ reason, folder, gitMessage }: WorktreeNotCreated) =>
    failed(
      "worktreeNotCreated",
      `The session's worktree could not be created${folder === undefined ? "" : ` in ${folder}`}: ${gitMessage?.trim() ?? worktreeFailures[reason]}.`,
    ),
  WorkingFolderDeleted: () =>
    failed(
      "workingFolderDeleted",
      "The session's working folder was deleted: the user must pick another one.",
    ),
  ProjectNotTrusted: () =>
    failed("projectNotTrusted", "The user has not trusted the session's project yet."),
}

export const sendToSession = (sessionId: string, fromSessionId: string | undefined, text: string) =>
  Effect.gen(function* () {
    const { client } = yield* Server
    return yield* client["session.sendToSession"]({
      sessionId,
      text,
      ...(fromSessionId === undefined ? {} : { fromSessionId }),
    }).pipe(
      Effect.catchTags({
        SessionNotFound: (error) => sessionNotFound(error.sessionId),
        SessionOutOfReach: (error) => sessionOutOfReach(error.sessionId, error.reason),
        SessionMessageDenied: () =>
          failed(
            "denied",
            "The user denied this message, so it was not sent. Do not send it again unless they ask.",
          ),
        ...sendFailures,
        HarnessNotInstalled: () =>
          failed("harnessNotInstalled", "The session's agent is not installed."),
      }),
    )
  })

const argumentsOf = ({ positionals }: Input) => sendArgumentsOf(positionals[0], positionals[1])

export const sessionSend: Command = {
  name: "session send",
  summary: "Send a message to a session",
  usage: 'ivin session send <session id> "<text>"',
  description:
    "Sends the message as the composer would: it waits behind a running turn, else starts one. Inside a session, it reaches only the other sessions of its project, shows as sent by that session, and waits until the user allows it, unless they allowed it already. Outside one, it is your own message.",
  options: {},
  maxArguments: 2,
  // The user may take long to answer the approval.
  timeLimitSeconds: null,
  check: (input) => {
    const parsed = argumentsOf(input)
    return parsed instanceof UsageError ? parsed : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const parsed = argumentsOf(input)
      if (parsed instanceof UsageError) return yield* parsed
      const session = yield* sendToSession(parsed.sessionId, callerOf(input.env), parsed.text)
      return {
        ok: true,
        text: `Sent the message to session ${session.id}.`,
        json: { sessionId: session.id, status: session.status },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
