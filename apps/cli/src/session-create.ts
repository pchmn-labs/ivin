import { Harness, type ChildWorkingFolder, type Session } from "@ivin/contracts/session"
import { Effect, Schema } from "effect"
import { type Command, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"
import { sessionNotFound } from "./session-annotation.ts"
import { callerOf, sessionOutOfReach } from "./session-reach.ts"
import { failed, sendFailures } from "./session-send.ts"

const worktreeStarts = new Map<string, ChildWorkingFolder>([
  ["default-branch", { kind: "new_worktree", from: "default_branch" }],
  ["last-commit", { kind: "new_worktree", from: "parent_commit" }],
])

export interface CreateArguments {
  readonly text: string
  readonly harness?: Harness
  readonly model?: string
  readonly effort?: string
  readonly permissionMode?: string
  readonly workingFolder?: ChildWorkingFolder
}

type Given = Readonly<
  Record<"text" | "harness" | "model" | "effort" | "permissionMode" | "worktree", unknown>
>

const optionNames = ["harness", "model", "effort", "permissionMode", "worktree"] as const

export const createArgumentsOf = (given: Given): CreateArguments | UsageError => {
  const { text } = given
  if (typeof text !== "string" || text.trim() === "")
    return new UsageError({ message: "A child session needs the text of its first message." })
  const options: Partial<Record<(typeof optionNames)[number], string>> = {}
  for (const name of optionNames) {
    const value = given[name]
    if (value === undefined || value === null) continue
    if (typeof value !== "string" || value.trim() === "")
      return new UsageError({ message: `${name} needs a value.` })
    options[name] = value.trim()
  }
  const { harness, worktree, ...runOptions } = options
  if (harness !== undefined && !Schema.is(Harness)(harness))
    return new UsageError({ message: `ivin runs no harness "${harness}".` })
  const workingFolder = worktree === undefined ? undefined : worktreeStarts.get(worktree)
  if (worktree !== undefined && workingFolder === undefined)
    return new UsageError({ message: "worktree must be default-branch or last-commit." })
  return {
    text,
    ...runOptions,
    ...(harness !== undefined && { harness }),
    ...(workingFolder !== undefined && { workingFolder }),
  }
}

const optionLabels = { model: "model", effort: "effort", permissionMode: "permission mode" }

export const createChild = (parentSessionId: string, given: CreateArguments) =>
  Effect.gen(function* () {
    const { client } = yield* Server
    return yield* client["session.createChild"]({ parentSessionId, ...given }).pipe(
      Effect.catchTags({
        ...sendFailures,
        SessionNotFound: (error) => sessionNotFound(error.sessionId),
        SessionOutOfReach: (error) => sessionOutOfReach(error.sessionId, error.reason),
        SessionCreationDenied: () =>
          failed(
            "denied",
            "The user denied this session, so it was not created. Do not create it again unless they ask.",
          ),
        HarnessNotInstalled: ({ harness }) =>
          failed(
            "harnessNotInstalled",
            `The harness ${harness} is not installed: list_harnesses, or ivin session harnesses, lists those that are.`,
          ),
        RunOptionNotOffered: ({ option, value }) =>
          failed(
            "runOptionNotOffered",
            `The ${optionLabels[option]} "${value}" is not offered by this harness or model: list_harnesses, or ivin session harnesses, lists what is.`,
          ),
      }),
    )
  })

export const createdLine = ({ id, status }: Session) =>
  status === "failed"
    ? `Created the child session ${id}, but its agent failed: the user sees the error in it.`
    : `Created the child session ${id}.`

const argumentsOf = (input: Input) => {
  const { positionals, values } = input
  const parsed = createArgumentsOf({
    text: positionals[0],
    harness: values["harness"],
    model: values["model"],
    effort: values["effort"],
    permissionMode: values["permission-mode"],
    worktree: values["worktree"],
  })
  if (parsed instanceof UsageError) return parsed
  // No option names another session: an agent would then skip the approval in its own.
  const sessionId = callerOf(input.env)
  return sessionId === undefined
    ? new UsageError({ message: "ivin session create works only inside an ivin session." })
    : { sessionId, given: parsed }
}

export const sessionCreate: Command = {
  name: "session create",
  summary: "Create a child session and send it its first message",
  usage:
    'ivin session create "<text>" [--harness <id>] [--model <id>] [--effort <id>] [--permission-mode <id>] [--worktree <start>]',
  description:
    "Creates a session in the project of the calling session, its parent, sends it the message and prints its id. An option left out takes the value a new session starts with. The child works in the parent's folder, or in a new worktree with --worktree. While the parent's agent works, it waits until the user allows it, unless they allowed it always. ivin session harnesses lists the values the options take.",
  options: {
    harness: { type: "string", value: "id", description: "The harness the child runs on" },
    model: { type: "string", value: "id", description: "Its model" },
    effort: { type: "string", value: "id", description: "Its effort" },
    "permission-mode": { type: "string", value: "id", description: "Its permission mode" },
    worktree: {
      type: "string",
      value: "start",
      description:
        "Works in a new worktree, from default-branch (origin's) or last-commit (the parent's)",
    },
  },
  maxArguments: 1,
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
      const session = yield* createChild(parsed.sessionId, parsed.given)
      return {
        ok: true,
        text: createdLine(session),
        json: { sessionId: session.id, status: session.status },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
