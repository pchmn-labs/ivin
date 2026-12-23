import { Cause, Effect, Exit, Option } from "effect"
import { parseArgs } from "node:util"
import {
  type CommandFailed,
  type Command,
  commandHelp,
  type Input,
  exitCode,
  mainHelp,
  type Result,
  sharedOptions,
  type UsageError,
} from "./command.ts"
import { socketPathOf, withServer } from "./connection.ts"
import { appCreate } from "./app-create.ts"
import { appList } from "./app-list.ts"
import { appLogs } from "./app-logs.ts"
import { appRestart, appStart, appStop } from "./app-run.ts"
import { doctor } from "./doctor.ts"
import { link } from "./link.ts"
import { mcp } from "./mcp.ts"
import { pluginCheck } from "./plugin-check.ts"
import { pluginMethods } from "./plugin-methods.ts"
import { pluginDisable, pluginEnable } from "./plugin-set-enabled.ts"
import { pluginInstall } from "./plugin-install.ts"
import { pluginList } from "./plugin-list.ts"
import { pluginLock } from "./plugin-lock.ts"
import { pluginLogs } from "./plugin-logs.ts"
import { pluginNew } from "./plugin-new.ts"
import { pluginReload } from "./plugin-reload.ts"
import { pluginSpec } from "./plugin-spec.ts"
import { pluginUninstall } from "./plugin-uninstall.ts"
import { pluginUpdate } from "./plugin-update.ts"
import { runMethod } from "./run.ts"
import { sessionAnnotate } from "./session-annotate.ts"
import { sessionCreate } from "./session-create.ts"
import { sessionHarnesses } from "./session-harnesses.ts"
import { sessionInspect } from "./session-inspect.ts"
import { sessionList } from "./session-list.ts"
import { sessionRead } from "./session-read.ts"
import { sessionSend } from "./session-send.ts"
import { sessionRename } from "./session-rename.ts"
import { settingsGet } from "./settings-get.ts"
import { settingsSet } from "./settings-set.ts"

const commands: readonly Command[] = [
  doctor,
  runMethod,
  sessionAnnotate,
  sessionRename,
  sessionInspect,
  sessionList,
  sessionRead,
  sessionSend,
  sessionHarnesses,
  sessionCreate,
  link,
  mcp,
  appCreate,
  appList,
  appStart,
  appStop,
  appRestart,
  appLogs,
  pluginList,
  pluginMethods,
  pluginSpec,
  pluginLock,
  pluginLogs,
  pluginReload,
  pluginDisable,
  pluginEnable,
  pluginCheck,
  pluginNew,
  pluginInstall,
  pluginUpdate,
  pluginUninstall,
  settingsGet,
  settingsSet,
]

interface Outcome {
  readonly code: number
  readonly text: string
  readonly json: Record<string, unknown>
  readonly toStderr?: boolean
  readonly silent?: boolean
}

const failure = (code: number, reason: string, message: string, text = message): Outcome => ({
  code,
  text,
  json: { ok: false, error: { reason, message } },
  toStderr: true,
})

const usageError = (message: string, help: string) =>
  failure(exitCode.usage, "usage", message, `${message}\n\n${help}`)

const helpOf = (text: string): Outcome => ({
  code: exitCode.ok,
  text,
  json: { ok: true, help: text },
})

const parse = (command: Command, args: readonly string[]) => {
  try {
    return parseArgs({
      args: [...args],
      options: Object.fromEntries(
        Object.entries({ ...command.options, ...sharedOptions }).map(([key, { type, short }]) => [
          key,
          short ? { type, short } : { type },
        ]),
      ),
      allowPositionals: true,
      strict: true,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // Node's message goes on about positionals that start with a dash.
    const unknown = /^Unknown option '([^']+)'/.exec(message)
    return usageError(unknown ? `Unknown option ${unknown[1]}.` : message, commandHelp(command))
  }
}

// `asJson` is unset when the arguments could not be parsed.
const run = async (args: readonly string[]): Promise<Outcome & { readonly asJson?: boolean }> => {
  const [name] = args
  if (name === undefined) return usageError("ivin needs a command.", mainHelp(commands))
  if (name === "--help" || name === "-h") return helpOf(mainHelp(commands))
  const words = (candidate: Command) => candidate.name.split(" ")
  const command = commands.find((candidate) =>
    words(candidate).every((word, index) => args[index] === word),
  )
  if (command === undefined) {
    return usageError(
      name.startsWith("-") ? `Unknown option ${name}.` : `Unknown command "${name}".`,
      mainHelp(commands),
    )
  }
  const parsed = parse(command, args.slice(words(command).length))
  if ("code" in parsed) return parsed
  const { values, positionals } = parsed
  const asJson = values["json"] === true
  return { asJson, ...(await runCommand(command, values, positionals)) }
}

const runCommand = async (
  command: Command,
  values: Input["values"],
  positionals: readonly string[],
): Promise<Outcome> => {
  if (values["help"] === true) return helpOf(commandHelp(command))
  if (positionals.length > command.maxArguments) {
    return usageError(
      `Unexpected argument "${positionals[command.maxArguments]}".`,
      commandHelp(command),
    )
  }

  const input = { values, positionals, env: process.env }
  const invalid = command.check?.(input) ?? null
  if (invalid !== null) return usageError(invalid.message, commandHelp(command))

  if (command.local === true) {
    const outcome = localOutcome(await Effect.runPromiseExit(localRun(command, input)))
    return command.stdio === true ? { ...outcome, silent: true } : outcome
  }

  const socketPath = socketPathOf(process.env)
  if (socketPath === null) {
    return failure(
      exitCode.notRunning,
      "notRunning",
      "The ivin that started this agent serves no socket, because another ivin already does. Quit both, then open one.",
    )
  }
  const exit = await Effect.runPromiseExit(
    withServer(socketPath, command.run(input), command.timeLimitSeconds),
  )
  if (Exit.isSuccess(exit)) return resultOutcome(exit.value)
  const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause))
  if (error?._tag === "NotRunning") {
    return failure(
      exitCode.notRunning,
      "notRunning",
      `ivin is not running: nothing answers on ${socketPath}. Open the ivin app, then run the command again.`,
    )
  }
  if (error?._tag === "UsageError") return usageError(error.message, commandHelp(command))
  if (error?._tag === "CommandFailed") return failure(exitCode.failed, error.reason, error.message)
  if (error?._tag === "NoAnswer") {
    return failure(exitCode.failed, "noAnswer", `ivin did not answer within ${error.seconds} s.`)
  }
  if (error?._tag === "ConnectionFailed") {
    return failure(exitCode.failed, "failed", `Could not connect to ivin on ${socketPath}.`)
  }
  return failure(
    exitCode.failed,
    "failed",
    "ivin could not answer the command. If the app failed, its error is in ~/.ivin/logs/ivin.log.",
  )
}

const resultOutcome = ({ ok, text, json }: Result): Outcome => ({
  code: ok ? exitCode.ok : exitCode.failed,
  text,
  json: { ok, ...json },
})

// A local command never reads `Server`.
const localRun = (command: Command, input: Input) =>
  command.run(input) as Effect.Effect<Result, UsageError | CommandFailed>

const localOutcome = (exit: Exit.Exit<Result, UsageError | CommandFailed>): Outcome => {
  if (Exit.isSuccess(exit)) return resultOutcome(exit.value)
  const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause))
  if (error?._tag === "UsageError") return failure(exitCode.usage, "usage", error.message)
  if (error?._tag === "CommandFailed") return failure(exitCode.failed, error.reason, error.message)
  return failure(exitCode.failed, "failed", "The command failed.")
}

const args = process.argv.slice(2)
const outcome = await run(args)
const json = outcome.asJson ?? args.includes("--json")
const stream = outcome.toStderr && !json ? process.stderr : process.stdout
// Writes to a pipe are asynchronous on macOS: exiting before they drain would cut the output.
if (outcome.silent === true) process.stdout.write("", () => process.exit(outcome.code))
else
  stream.write(`${json ? JSON.stringify(outcome.json) : outcome.text}\n`, () =>
    process.exit(outcome.code),
  )
