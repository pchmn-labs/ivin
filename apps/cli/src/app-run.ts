import { Effect } from "effect"
import { appNameOf, notTrusted, resolveApp, runText } from "./app-find.ts"
import { CommandFailed, type Command, UsageError } from "./command.ts"
import { Server } from "./connection.ts"

const check =
  (command: string): NonNullable<Command["check"]> =>
  (input) => {
    const name = appNameOf(input, command)
    return name instanceof UsageError ? name : null
  }

export const appStart: Command = {
  name: "app start",
  summary: "Start a mini-app and print its state and port",
  usage: "ivin app start <name>",
  description:
    "Starts the mini-app with this name, as `ivin app list` names it, and prints the state of its run. From a git worktree, it starts the worktree's own copy of a project mini-app, so that each worktree runs on its own port. A started mini-app runs until `ivin app stop` or until ivin quits. A project mini-app the user has not trusted does not start: the user trusts it in ivin.",
  options: {},
  maxArguments: 1,
  timeLimitSeconds: 300,
  check: check("start"),
  run: (input) =>
    Effect.gen(function* () {
      const name = appNameOf(input, "start")
      if (name instanceof UsageError) return yield* name
      const { client } = yield* Server
      const { ref, isWorktreeCopy } = yield* resolveApp(name, process.cwd())
      const run = yield* client["miniApp.start"](ref).pipe(
        Effect.catchTags({
          MiniAppNotFound: () =>
            Effect.fail(
              new CommandFailed({
                reason: "appNotFound",
                message: `No mini-app is named ${name}.`,
              }),
            ),
          MiniAppNotTrusted: () => Effect.fail(notTrusted(name, isWorktreeCopy)),
          MiniAppRunNotFound: ({ folder }) =>
            Effect.fail(
              new CommandFailed({
                reason: "appNotFound",
                message: `${folder} has no copy of mini-app ${name}.`,
              }),
            ),
        }),
      )
      return { ok: true, text: `${name}: ${runText(run)}`, json: { name, run } }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}

export const appStop: Command = {
  name: "app stop",
  summary: "Stop a mini-app",
  usage: "ivin app stop <name>",
  description:
    "Stops the runs of the mini-app with this name, from the project's checkout or from a worktree.",
  options: {},
  maxArguments: 1,
  check: check("stop"),
  run: (input) =>
    Effect.gen(function* () {
      const name = appNameOf(input, "stop")
      if (name instanceof UsageError) return yield* name
      const { client } = yield* Server
      const { ref } = yield* resolveApp(name, process.cwd())
      yield* client["miniApp.stop"](ref).pipe(
        Effect.catchTag("MiniAppNotFound", () =>
          Effect.fail(
            new CommandFailed({ reason: "appNotFound", message: `No mini-app is named ${name}.` }),
          ),
        ),
      )
      return { ok: true, text: `Stopped ${name}.`, json: { name } }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
