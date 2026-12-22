import type {
  MiniAppNotFound,
  MiniAppNotTrusted,
  MiniAppRun,
  MiniAppRunNotFound,
} from "@ivin/contracts/mini-app"
import { Duration, Effect, Option, Stream } from "effect"
import { appNameOf, notTrusted, resolveApp, runFolderText, runText, stateText } from "./app-find.ts"
import { CommandFailed, type Command, type Result, UsageError } from "./command.ts"
import { Server } from "./connection.ts"

// Under the command's time limit, which a first `pnpm install` can come close to.
const WAIT_SECONDS = 280
const OUTPUT_LINES = 20

const check =
  (command: string): NonNullable<Command["check"]> =>
  (input) => {
    const name = appNameOf(input, command)
    return name instanceof UsageError ? name : null
  }

const isSettled = (run: MiniAppRun) =>
  run.state._tag === "running" || run.state._tag === "failed" || run.state._tag === "stopped"

const lastLines = (output: string) => output.trimEnd().split("\n").slice(-OUTPUT_LINES).join("\n")

// Follows the run until it is running, failed or stopped; `say` tells what a long wait is for.
export const settledRun = <E>(
  name: string,
  states: Stream.Stream<MiniAppRun, E>,
  output: Effect.Effect<string, E>,
  say: (line: string) => void,
  seconds = WAIT_SECONDS,
): Effect.Effect<Result, E | CommandFailed> =>
  Effect.gen(function* () {
    let last: MiniAppRun | null = null
    let saidInstall = false
    const settled = yield* states.pipe(
      Stream.tap((run) =>
        Effect.sync(() => {
          last = run
          if (run.state._tag === "installing" && !saidInstall) {
            saidInstall = true
            say(`${name}: installing its dependencies with pnpm install before it starts…`)
          }
        }),
      ),
      Stream.filter(isSettled),
      Stream.runHead,
      Effect.timeoutOption(Duration.seconds(seconds)),
      Effect.map(Option.flatten),
    )
    if (Option.isNone(settled)) {
      const state = last === null ? "starting" : stateText((last as MiniAppRun).state)
      return yield* new CommandFailed({
        reason: "notReady",
        message: `${name} is still ${state} after ${seconds} s: \`ivin app logs ${name}\` shows its output.`,
      })
    }
    const run = settled.value
    if (run.state._tag === "running") {
      const url = `http://127.0.0.1:${run.state.port}/`
      return {
        ok: true,
        text: `${name}: running at ${url} (${runFolderText(run)})`,
        json: { name, run, port: run.state.port, url },
      }
    }
    if (run.state._tag === "stopped") {
      return yield* new CommandFailed({
        reason: "appStopped",
        message: `${name} was stopped before it was ready.`,
      })
    }
    const tail = lastLines(yield* output)
    return yield* new CommandFailed({
      reason: "appFailed",
      message: `${name}: ${runText(run)}${tail === "" ? "" : `\nLast lines of its output:\n${tail}`}`,
    })
  })

const appNotFound = (name: string) =>
  new CommandFailed({ reason: "appNotFound", message: `No mini-app is named ${name}.` })

const noCopy = (name: string, folder: string) =>
  new CommandFailed({
    reason: "appNotFound",
    message: `${folder} has no copy of mini-app ${name}.`,
  })

type RunError = MiniAppNotFound | MiniAppNotTrusted | MiniAppRunNotFound

const isRunError = (error: { readonly _tag: string }): error is RunError =>
  error._tag === "MiniAppNotFound" ||
  error._tag === "MiniAppNotTrusted" ||
  error._tag === "MiniAppRunNotFound"

const runCommand = (command: "start" | "restart") => (input: Parameters<Command["run"]>[0]) =>
  Effect.gen(function* () {
    const name = appNameOf(input, command)
    if (name instanceof UsageError) return yield* name
    const { client } = yield* Server
    const { ref, isWorktreeCopy } = yield* resolveApp(name, process.cwd())
    const failed = <E extends { readonly _tag: string }>(error: E | RunError) =>
      !isRunError(error)
        ? error
        : error._tag === "MiniAppNotFound"
          ? appNotFound(name)
          : error._tag === "MiniAppNotTrusted"
            ? notTrusted(name, isWorktreeCopy)
            : noCopy(name, error.folder)
    const start = client["miniApp.start"](ref)
    yield* (
      command === "start"
        ? start
        : client["miniApp.restart"](ref).pipe(
            // A mini-app that does not run is started.
            Effect.catchTag("MiniAppRunNotFound", () => start),
          )
    ).pipe(Effect.mapError(failed))
    return yield* settledRun(
      name,
      client["miniApp.attach"](ref).pipe(Stream.mapError(failed)),
      client["miniApp.output"](ref).pipe(
        Stream.take(1),
        Stream.runHead,
        Effect.map((event) => (Option.isSome(event) ? event.value.data : "")),
        Effect.catchTags({
          MiniAppNotFound: () => Effect.succeed(""),
          MiniAppRunNotFound: () => Effect.succeed(""),
        }),
      ),
      (line) => void process.stderr.write(`${line}\n`),
    )
  }).pipe(Effect.catchTag("RpcClientError", Effect.die))

export const appStart: Command = {
  name: "app start",
  summary: "Start a mini-app and print its address once it is ready",
  usage: "ivin app start <name>",
  description:
    "Starts the mini-app with this name, as `ivin app list` names it, and returns once its page answers, printing its address (http://127.0.0.1:<port>/); with --json, `port` and `url`. A run gets the port it had last time when that port is free, so its page keeps its localStorage. When it fails to start, prints the last lines of its output. A first start runs `pnpm install` and can take a few minutes. From a git worktree, it starts the worktree's own copy of a project mini-app, so that each worktree runs on its own port. A started mini-app runs until `ivin app stop` or until ivin quits. A project mini-app the user has not trusted does not start: the user trusts it in ivin.",
  options: {},
  maxArguments: 1,
  timeLimitSeconds: 300,
  check: check("start"),
  run: runCommand("start"),
}

export const appRestart: Command = {
  name: "app restart",
  summary: "Stop a mini-app's process and start it again",
  usage: "ivin app restart <name>",
  description:
    "Stops the process of the mini-app with this name and starts it again, or starts it when it does not run, then returns once its page answers, as `ivin app start` does. From a git worktree, it restarts the worktree's own copy of a project mini-app.",
  options: {},
  maxArguments: 1,
  timeLimitSeconds: 300,
  check: check("restart"),
  run: runCommand("restart"),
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
      // Without the project: a stop ends the runs of every project.
      yield* client["miniApp.stop"]({ appId: ref.appId, folder: ref.folder }).pipe(
        Effect.catchTag("MiniAppNotFound", () => Effect.fail(appNotFound(name))),
      )
      return { ok: true, text: `Stopped ${name}.`, json: { name } }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
