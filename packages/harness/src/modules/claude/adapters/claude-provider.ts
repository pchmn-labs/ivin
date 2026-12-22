import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile, readdir } from "node:fs/promises"
import { homedir } from "node:os"
import { randomUUID } from "node:crypto"
import type { AgentCommand, RunOptions } from "@ivin/contracts/session"
import type { HarnessOutput } from "@ivin/contracts/transcript"
import type { Duration, Scope } from "effect"
import { Effect, Layer, Stream } from "effect"
import {
  HarnessError,
  HarnessProvider,
  type HarnessRun,
  type McpServer,
} from "../../../shared/harness-provider.ts"
import { HarnessVariables, type Variables, processEnv } from "../../../shared/harness-variables.ts"
import { listedOptions } from "../../../shared/listed-options.ts"
import { boundedLines } from "../../../shared/bounded-lines.ts"
import { signalGroup } from "../../../shared/stop-group.ts"
import { makeTurnOpening } from "../../../shared/turn-opening.ts"
import {
  approvalResponseLine,
  questionResponseLine,
  tooLongRequestLine,
  withdrawRequestLine,
  withdrawResponse,
} from "../rules/control-response.ts"
import { claudeArgs } from "../rules/claude-args.ts"
import { resumePoint } from "../rules/resume-point.ts"
import { claudeRunOptions } from "../rules/run-options.ts"
import { completeTextWithClaude } from "./complete-text.ts"
import { findOnPath } from "../../../shared/find-on-path.ts"
import { existingPaths } from "../../../shared/existing-paths.ts"
import { readTail } from "../../../shared/read-tail.ts"
import { listClaudeModels } from "./list-models.ts"
import {
  agentCommands,
  type CommandEntry,
  commandEntriesFromInitialize,
  commandsOfRun,
  initialFacts,
  runListsSameNames,
} from "../rules/agent-commands.ts"
import {
  controlRequestInput,
  decodeParsedLine,
  parseClaudeLine,
} from "../rules/decode-claude-line.ts"
import { folderCache } from "../../../shared/folder-cache.ts"
import { askInitialize } from "./ask-initialize.ts"
import { describeExit, type ProcessExit } from "../rules/describe-exit.ts"
import { claudeConfigFolder } from "../rules/config-folder.ts"
import { claudeUpdates } from "./updates.ts"
import { claudeSkillsFolder } from "../rules/skills-folder.ts"
import { todoChange } from "../rules/todo-change.ts"
import { toolActivity } from "../rules/tool-activity.ts"
import { toolKind } from "../rules/tool-kind.ts"
import { userMessageLine } from "../rules/user-message-line.ts"

const EVENT_BUFFER = 64
const STDERR_LIMIT = 8_192
const DEFAULT_KILL_GRACE: Duration.Input = "2 seconds"
const LIST_MODELS_TIMEOUT: Duration.Input = "10 seconds"
const COMPLETE_TEXT_TIMEOUT: Duration.Input = "30 seconds"
const LIST_COMMANDS_TIMEOUT: Duration.Input = "20 seconds"
const WITHDRAW_TIMEOUT: Duration.Input = "10 seconds"

const isThinking = (output: HarnessOutput) =>
  output.type === "thinking" || (output.type === "delta" && output.kind === "thinking")

// Searched in every project folder: the session may have moved since Claude Code wrote it.
const sessionFiles = async (
  providerSessionId: string,
  env: NodeJS.ProcessEnv,
): Promise<readonly string[]> => {
  const projects = `${claudeConfigFolder(env, homedir())}/projects`
  const folders = await readdir(projects).catch(() => [])
  return existingPaths(folders.map((folder) => `${projects}/${folder}/${providerSessionId}.jsonl`))
}

const readSessionFile = async (
  providerSessionId: string,
  env: NodeJS.ProcessEnv,
): Promise<string | null> => {
  const [path] = await sessionFiles(providerSessionId, env)
  return path === undefined ? null : readFile(path, "utf8").catch(() => null)
}

interface Resume {
  readonly providerSessionId: string | null
  readonly at: string | null
}

const resumeWithout = async (
  providerSessionId: string,
  dropTurn: string,
  env: NodeJS.ProcessEnv,
): Promise<Resume> => {
  const file = await readSessionFile(providerSessionId, env)
  const point = file === null ? { type: "as_is" as const } : resumePoint(file, dropTurn)
  if (point.type === "fresh") return { providerSessionId: null, at: null }
  return {
    providerSessionId,
    at: point.type === "at" ? point.messageId : null,
  }
}

const spawnClaude = (
  sessionId: string,
  cwd: string,
  options: RunOptions,
  { providerSessionId, at }: Resume,
  extraDirectories: readonly string[],
  env: Readonly<Record<string, string>>,
  promptSuggestions: boolean,
  thinkingText: boolean,
  mcpServers: readonly McpServer[],
  persist: boolean,
  record: ((line: string) => void) | undefined,
) => {
  const args = claudeArgs(
    options,
    providerSessionId,
    extraDirectories,
    at,
    promptSuggestions,
    thinkingText,
    mcpServers,
    persist,
  )
  const child = spawn("claude", args, {
    cwd,
    env: { ...process.env, ...env, IVIN_SESSION_ID: sessionId },
    stdio: ["pipe", "pipe", "pipe"],
    detached: true,
  })
  let stderr = ""
  child.stderr.setEncoding("utf8")
  child.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-STDERR_LIMIT)
  })
  const splitter = child.stdout.pipe(boundedLines())
  // Taken now: an iterator made after the stream ended would never end.
  const iterator = splitter[Symbol.asyncIterator]()
  // A line too long to keep is not recorded: the decoder reports it.
  const recorded = {
    next: async () => {
      const line = await iterator.next()
      if (!line.done && typeof line.value === "string") record?.(line.value)
      return line
    },
    return: () => iterator.return!(),
  }
  const lines = { [Symbol.asyncIterator]: () => (record ? recorded : iterator) }
  const exited = new Promise<ProcessExit>((resolve) => {
    child.once("error", (error) => {
      // A process that never started leaves stdout open, which would stall the stream.
      splitter.end()
      resolve({ error })
    })
    child.once("close", (code, signal) => resolve({ code, signal }))
  })
  const started = new Promise<ProcessExit | undefined>((resolve) => {
    child.once("spawn", () => resolve(undefined))
    child.once("error", (error) => resolve({ error }))
  })
  // A failed write (the process is gone) is reported by `exited`; an unhandled stream error would crash the app.
  child.stdin.on("error", () => {})
  return { child, lines, exited, started, stderr: () => stderr.trim() }
}

const listedCommands = (
  timeout: Duration.Input,
  scope: Scope.Scope,
  userVariables: Effect.Effect<Variables>,
) => {
  let facts = initialFacts
  const entriesByFolders = folderCache<readonly CommandEntry[], HarnessError>(scope)
  const list = (
    cwd: string,
    extraDirectories: readonly string[],
  ): Effect.Effect<readonly AgentCommand[], HarnessError> =>
    Effect.flatMap(userVariables, (variables) => {
      entriesByFolders.keepOnly(variables)
      const key = entriesByFolders.keyOf(cwd, extraDirectories, variables)
      const entries = entriesByFolders.get(key)
      if (entries) return Effect.succeed(agentCommands(entries, facts))
      return entriesByFolders
        .once(
          key,
          askInitialize(
            cwd,
            commandEntriesFromInitialize,
            timeout,
            processEnv(variables),
            extraDirectories,
          ).pipe(Effect.tap((listed) => Effect.sync(() => entriesByFolders.set(key, listed)))),
        )
        .pipe(Effect.map((listed) => agentCommands(listed, facts)))
    })
  const learnFromRun = (
    cwd: string,
    extraDirectories: readonly string[],
    variables: Variables,
    line: unknown,
  ) => {
    const run = commandsOfRun(line)
    if (!run) return
    facts = run.facts
    const key = entriesByFolders.keyOf(cwd, extraDirectories, variables)
    const entries = entriesByFolders.get(key)
    if (entries && !runListsSameNames(entries, run)) entriesByFolders.delete(key)
  }
  return { list, learnFromRun, forgetFolder: entriesByFolders.forgetFolder }
}

export const layerClaudeWith = (
  killGrace: Duration.Input,
  listTimeout: Duration.Input = LIST_MODELS_TIMEOUT,
) =>
  Layer.effect(HarnessProvider)(
    Effect.gen(function* () {
      const scope = yield* Effect.scope
      const userVariables = (yield* HarnessVariables)("claude")
      const userEnv = Effect.map(userVariables, processEnv)
      const commands = listedCommands(LIST_COMMANDS_TIMEOUT, scope, userVariables)
      return HarnessProvider.of({
        id: "claude",
        runOptions: listedOptions(
          userVariables,
          (variables) =>
            Effect.map(listClaudeModels(listTimeout, processEnv(variables)), (models) => ({
              options: claudeRunOptions(models),
              // Keeping an empty answer would pin the four aliases until ivin restarts.
              keep: models.length > 0,
            })),
          scope,
        ),
        program: Effect.sync(() => ({
          name: "claude",
          path: findOnPath("claude"),
          install: "npm install -g @anthropic-ai/claude-code",
        })),
        updates: claudeUpdates(userEnv),
        skillsFolder: Effect.map(userEnv, (env) => claudeSkillsFolder(env, homedir())),
        completeText: (prompt) =>
          Effect.flatMap(userEnv, (env) =>
            completeTextWithClaude(prompt, COMPLETE_TEXT_TIMEOUT, env),
          ),
        listCommands: commands.list,
        forgetFolder: commands.forgetFolder,
        readTaskOutput: (path) => Effect.promise(() => readTail(path).catch(() => "")),
        providerFiles: (providerSessionId) =>
          Effect.flatMap(userEnv, (env) =>
            Effect.promise(() => sessionFiles(providerSessionId, env)),
          ),
        toolActivity,
        todoChange,
        toolKind,
        start: ({
          sessionId,
          cwd,
          extraDirectories,
          options,
          providerSessionId,
          dropTurn = null,
          env = {},
          mcpServers = [],
          promptSuggestions = true,
          thinkingText = true,
          persist = true,
          record,
        }) =>
          Effect.gen(function* () {
            // spawn reports a missing cwd as ENOENT, the same as a missing binary.
            if (!existsSync(cwd)) {
              return yield* new HarnessError({
                message: `The working folder does not exist: ${cwd}`,
              })
            }
            const variables = yield* userVariables
            const resume =
              providerSessionId === null || dropTurn === null
                ? { providerSessionId, at: null }
                : yield* Effect.promise(() =>
                    resumeWithout(providerSessionId, dropTurn, processEnv(variables)),
                  )
            let stoppedByIvin = false
            const { child, lines, exited, started, stderr } = yield* Effect.acquireRelease(
              Effect.sync(() =>
                spawnClaude(
                  sessionId,
                  cwd,
                  options,
                  resume,
                  extraDirectories,
                  { ...env, ...variables },
                  promptSuggestions,
                  thinkingText,
                  mcpServers,
                  persist,
                  record,
                ),
              ),
              ({ child, exited }) =>
                Effect.gen(function* () {
                  stoppedByIvin = true
                  child.stdin.destroy()
                  // Without a pid, signalling -pid would hit this whole process group.
                  const pid = child.pid
                  if (pid === undefined) return
                  signalGroup(pid, "SIGTERM")
                  // A process that ignores SIGTERM must not hold the finalizer or outlive the app.
                  yield* Effect.promise(() => exited).pipe(Effect.timeout(killGrace), Effect.ignore)
                  // Children that outlived the leader, or ignored SIGTERM, die here.
                  signalGroup(pid, "SIGKILL")
                }),
            )

            const failedToStart = yield* Effect.promise(() => started)
            if (failedToStart) {
              return yield* new HarnessError({
                message: describeExit(failedToStart, ""),
                cause: failedToStart,
              })
            }

            const ended = Stream.fromEffect(
              Effect.promise(() => exited).pipe(
                Effect.flatMap((exit) =>
                  Effect.fail(
                    new HarnessError({
                      message: describeExit(exit, stderr(), { stoppedByIvin }),
                      cause: exit,
                    }),
                  ),
                ),
              ),
            )
            const openRequests = new Map<string, unknown>()
            const withdrawals = new Map<string, (result: boolean | string) => void>()
            const turnOpening = makeTurnOpening()
            const events = Stream.unwrap(
              Effect.sync(() => {
                let lastStatus: string | undefined
                return Stream.fromAsyncIterable(
                  lines,
                  (cause) => new HarnessError({ message: "Could not read claude's output", cause }),
                ).pipe(
                  Stream.map(parseClaudeLine),
                  Stream.tap((line) =>
                    Effect.sync(() => {
                      commands.learnFromRun(cwd, extraDirectories, variables, line)
                      const answer = withdrawals.size === 0 ? undefined : withdrawResponse(line)
                      if (answer) withdrawals.get(answer.requestId)?.(answer.result)
                      const refusal = tooLongRequestLine(line)
                      if (refusal !== null) child.stdin.write(`${refusal}\n`)
                    }),
                  ),
                  Stream.map(decodeParsedLine),
                  Stream.flattenIterable,
                  Stream.tap((output: HarnessOutput) =>
                    Effect.sync(() => {
                      if (output.type === "status" && output.status === "idle") openRequests.clear()
                      if (output.type === "approval_request")
                        openRequests.set(output.requestId, output.input)
                      if (output.type === "question_request")
                        openRequests.set(output.requestId, controlRequestInput(output.raw))
                    }),
                  ),
                  // Without --thinking-display, Claude Code still sends the text of its narration blocks.
                  Stream.filter((output: HarnessOutput) => thinkingText || !isThinking(output)),
                  Stream.filter((output: HarnessOutput) => {
                    // A turn like /compact ends in an idle with no running before it.
                    if (output.type === "message_read") lastStatus = undefined
                    if (output.type !== "status") return true
                    const repeated = output.status === lastStatus
                    lastStatus = output.status
                    return !repeated
                  }),
                  // Ahead of the buffer, so it sees what the agent does before the server reads it.
                  Stream.tap((output: HarnessOutput) =>
                    Effect.sync(() => turnOpening.observe(output)),
                  ),
                  Stream.concat(ended),
                  Stream.buffer({ capacity: EVENT_BUFFER }),
                )
              }),
            )

            const run: HarnessRun = {
              events,
              send: (message) =>
                Effect.callback<void, HarnessError>((resume) => {
                  child.stdin.write(`${userMessageLine(message)}\n`, (error) =>
                    resume(
                      error
                        ? Effect.fail(
                            new HarnessError({
                              message: "Could not write to claude",
                              cause: error,
                            }),
                          )
                        : Effect.void,
                    ),
                  )
                }),
              respond: (answer) =>
                Effect.suspend(() => {
                  const { requestId } = answer
                  if (!openRequests.has(requestId))
                    return Effect.fail(
                      new HarnessError({ message: `No approval request is open for ${requestId}` }),
                    )
                  const input = openRequests.get(requestId)
                  const line =
                    "allow" in answer
                      ? approvalResponseLine(requestId, answer.allow, input)
                      : questionResponseLine(requestId, input, answer.answers)
                  return Effect.callback<void, HarnessError>((resume) => {
                    child.stdin.write(`${line}\n`, (error) =>
                      resume(
                        error
                          ? Effect.fail(
                              new HarnessError({
                                message: "Could not write to claude",
                                cause: error,
                              }),
                            )
                          : Effect.sync(() => void openRequests.delete(requestId)),
                      ),
                    )
                  })
                }),
              interrupt: (turn) =>
                Effect.sync(() => {
                  if (!turnOpening.stops(turn)) return
                  const request = {
                    type: "control_request",
                    request_id: randomUUID(),
                    request: { subtype: "interrupt" },
                  }
                  child.stdin.write(`${JSON.stringify(request)}\n`)
                }),
              stopTask: (taskId) =>
                Effect.sync(() => {
                  const request = {
                    type: "control_request",
                    request_id: randomUUID(),
                    request: { subtype: "stop_task", task_id: taskId },
                  }
                  child.stdin.write(`${JSON.stringify(request)}\n`)
                }),
              withdraw: (messageId) =>
                Effect.callback<boolean, HarnessError>((resume) => {
                  const requestId = randomUUID()
                  withdrawals.set(requestId, (result) => {
                    withdrawals.delete(requestId)
                    resume(
                      typeof result === "boolean"
                        ? Effect.succeed(result)
                        : Effect.fail(new HarnessError({ message: result })),
                    )
                  })
                  child.stdin.write(`${withdrawRequestLine(requestId, messageId)}\n`)
                  return Effect.sync(() => void withdrawals.delete(requestId))
                }).pipe(
                  Effect.timeoutOrElse({
                    duration: WITHDRAW_TIMEOUT,
                    orElse: () =>
                      Effect.fail(
                        new HarnessError({ message: "Claude Code did not answer in time" }),
                      ),
                  }),
                ),
            }
            return run
          }),
      })
    }),
  )

export const layerClaude = layerClaudeWith(DEFAULT_KILL_GRACE)
