import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { tmpdir } from "node:os"
import type { AgentCommand, Harness } from "@ivin/contracts/session"
import type { HarnessOutput, ToolKind } from "@ivin/contracts/transcript"
import { Cause, type Duration, Effect, Layer, Queue, Stream } from "effect"
import { findOnPath } from "../../../shared/find-on-path.ts"
import { folderCache } from "../../../shared/folder-cache.ts"
import { HarnessVariables, type Variables, processEnv } from "../../../shared/harness-variables.ts"
import { readTail } from "../../../shared/read-tail.ts"
import { listedOptions } from "../../../shared/listed-options.ts"
import {
  HarnessError,
  HarnessProvider,
  type HarnessRun,
  type ProgramUpdates,
  type UserMessage,
  type TodoChange,
  type ToolOutcome,
  type ToolUse,
} from "../../../shared/harness-provider.ts"
import { commandsOfUpdate, labelCommands } from "../rules/agent-commands.ts"
import { capabilitiesOf, initializeParams, sessionParams } from "../rules/capabilities.ts"
import {
  type ConfigCategory,
  type ModelName,
  type PermissionModes,
  acpRunOptions,
  configChange,
  configOptionsOf,
  currentValue,
  offeredValues,
} from "../rules/config-options.ts"
import { continuationText, folderInPage, historyText } from "../rules/continuation.ts"
import { acpDecoder } from "../rules/decode-acp.ts"
import { asksForServerTool } from "../rules/trusted-tool.ts"
import { describeExit } from "../rules/describe-exit.ts"
import { CANCELLED_OUTCOME, permissionOutcome } from "../rules/permission-answer.ts"
import {
  CANCELLED_ELICITATION,
  DECLINED_ELICITATION,
  type ElicitationForm,
  elicitationAnswer,
  elicitationForm,
} from "../rules/elicitation.ts"
import { promptBlocks } from "../rules/prompt-blocks.ts"
import { replayLog } from "../rules/replay-log.ts"
import type { AcpTaskExtension, TaskNotice, TaskWatch } from "../rules/task-extension.ts"
import { acpToolActivity, toolKindOfAcp } from "../rules/tool-kind.ts"
import { signalGroup } from "../../../shared/stop-group.ts"
import { type AgentCommandLine, spawnAgent, stopAgent } from "./agent-process.ts"
import { askSession } from "./ask-session.ts"
import { type SkillFolders, readSkillNames } from "./skill-folders.ts"
import { RpcError, rpcConnection } from "./json-rpc.ts"
import { makeTurnOpening } from "../../../shared/turn-opening.ts"

const DEFAULT_KILL_GRACE: Duration.Input = "2 seconds"
const ASK_TIMEOUT: Duration.Input = "20 seconds"
// Each call before the first message; a stuck agent would otherwise hold the session.
const START_CALL_TIMEOUT: Duration.Input = "60 seconds"
const METHOD_NOT_FOUND = -32601
// ACP marks no end to a turn the agent starts itself: it ends once its updates stop this long.
const OWN_TURN_QUIET_MS = 10_000
const COMMAND_POLL_MS = 1_000
const LISTED_PAGES = 20
// The updates that show the agent took a prompt, unlike the commands or options it sends unasked.
const TURN_UPDATES = new Set([
  "user_message_chunk",
  "agent_message_chunk",
  "agent_thought_chunk",
  "tool_call",
  "plan",
])

// What a harness module tells the ACP provider about its agent; an `env` is the agent's whole environment.
export interface AcpAgent extends AgentCommandLine {
  readonly id: Harness
  // As the user reads it in messages: "OpenCode".
  readonly name: string
  readonly install: string
  readonly updates: (env: Effect.Effect<NodeJS.ProcessEnv>) => ProgramUpdates
  readonly skillsFolder: string | null
  // Where the agent reads skills: ACP lists them as commands, with nothing that tells them apart.
  readonly skillFolders: (env: NodeJS.ProcessEnv) => SkillFolders
  readonly completeText:
    | ((prompt: string, env: NodeJS.ProcessEnv) => Effect.Effect<string, HarnessError>)
    | null
  readonly permissionModes: PermissionModes
  readonly modelName: ModelName
  // The effort a session runs with on `model`, for an agent that keeps one per model outside ACP.
  readonly sessionEffort?: (
    effort: string,
    model: string,
    env: NodeJS.ProcessEnv,
  ) => Effect.Effect<string>
  // The kind of each tool the agent names, for calls stored before this server saw one run.
  readonly toolKinds: Readonly<Record<string, ToolKind>>
  readonly todoChange: (call: ToolUse, result: ToolOutcome) => TodoChange | null
  readonly tasks: AcpTaskExtension | null
  // Follows the tasks a session starts from outside ACP; `notice` answers whether the run took it.
  readonly watchTasks?: (
    sessionId: string,
    notice: (notice: TaskNotice) => boolean,
    agentPid: number | undefined,
  ) => TaskWatch
  // Each of its thoughts heads its own step in a turn's work, as its sentences do.
  readonly thoughtsHeadSteps: boolean
  // True for the error the agent answers a resume with when the session started in another folder.
  readonly refusesOtherFolder: (error: {
    readonly code: number | null
    readonly message: string
  }) => boolean
  // Turns a known RPC error (such as missing sign-in) into an actionable message; null keeps the default.
  readonly describeError?: (error: {
    readonly code: number | null
    readonly message: string
  }) => string | null
  readonly providerFiles: (
    providerSessionId: string,
    env: NodeJS.ProcessEnv,
  ) => Promise<readonly string[]>
}

export interface AcpTimings {
  readonly killGrace?: Duration.Input
  readonly askTimeout?: Duration.Input
  readonly ownTurnQuietMs?: number
  readonly commandPollMs?: number
}

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

// EPERM: the process runs under another user, so it is alive.
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM"
  }
}

// The group first, with the processes the command started; the command alone when it leads none.
const signalCommand = (pid: number) => {
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGTERM")
      return
    } catch {}
  }
}

export const layerAcp = (
  agent: AcpAgent,
  {
    killGrace = DEFAULT_KILL_GRACE,
    askTimeout = ASK_TIMEOUT,
    ownTurnQuietMs = OWN_TURN_QUIET_MS,
    commandPollMs = COMMAND_POLL_MS,
  }: AcpTimings = {},
) =>
  Layer.effect(HarnessProvider)(
    Effect.gen(function* () {
      const scope = yield* Effect.scope
      const userVariables = (yield* HarnessVariables)(agent.id)
      const userEnv = Effect.map(userVariables, processEnv)
      const { completeText } = agent
      const ask = (
        cwd: string,
        extraDirectories: readonly string[],
        variables: Variables,
        waitForCommands = true,
      ) =>
        askSession(agent, cwd, extraDirectories, askTimeout, killGrace, variables, waitForCommands)

      const runOptions = listedOptions(
        userVariables,
        (variables) =>
          ask(tmpdir(), [], variables, false).pipe(
            Effect.map(({ configOptions }) =>
              acpRunOptions(configOptions, agent.permissionModes, agent.modelName),
            ),
            Effect.catch(() =>
              Effect.succeed(acpRunOptions([], agent.permissionModes, agent.modelName)),
            ),
            // Keeping an empty answer would leave no model until ivin restarts.
            Effect.map((options) => ({ options, keep: options.model.values.length > 0 })),
          ),
        scope,
      )

      const commandsByFolders = folderCache<readonly AgentCommand[], HarnessError>(scope)
      const listedCommands = (cwd: string, extraDirectories: readonly string[]) =>
        Effect.flatMap(userVariables, (variables) => {
          commandsByFolders.keepOnly(variables)
          const key = commandsByFolders.keyOf(cwd, extraDirectories, variables)
          const listed = commandsByFolders.get(key)
          if (listed) return Effect.succeed(listed)
          return commandsByFolders.once(
            key,
            ask(cwd, extraDirectories, variables).pipe(
              Effect.map(({ commands }) => {
                // A run that listed its commands meanwhile knows better; a session that listed none is asked again.
                const live = commandsByFolders.get(key)
                if (live) return live
                if (commands !== null) commandsByFolders.set(key, commands)
                return commands ?? []
              }),
            ),
          )
        })
      // The skill folders are read on each listing, so a skill added since shows as one.
      const listCommands = (cwd: string, extraDirectories: readonly string[]) =>
        Effect.zipWith(
          listedCommands(cwd, extraDirectories),
          Effect.flatMap(userEnv, (env) => readSkillNames(agent.skillFolders(env), cwd)),
          labelCommands,
          { concurrent: true },
        )

      const learnedKinds = new Map<string, ToolKind>()
      const toolKind = (name: string): ToolKind =>
        agent.toolKinds[name] ?? learnedKinds.get(name) ?? "other"

      return HarnessProvider.of({
        id: agent.id,
        runOptions,
        program: Effect.sync(() => ({
          name: agent.command,
          path: findOnPath(agent.command),
          install: agent.install,
        })),
        updates: agent.updates(userEnv),
        skillsFolder: Effect.succeed(agent.skillsFolder),
        completeText:
          completeText === null
            ? null
            : (prompt) => Effect.flatMap(userEnv, (env) => completeText(prompt, env)),
        listCommands,
        forgetFolder: commandsByFolders.forgetFolder,
        readTaskOutput: (path) => Effect.promise(() => readTail(path).catch(() => "")),
        providerFiles: (providerSessionId) =>
          Effect.flatMap(userEnv, (env) =>
            Effect.promise(() => agent.providerFiles(providerSessionId, env).catch(() => [])),
          ),
        toolActivity: acpToolActivity(toolKind),
        toolKind,
        todoChange: agent.todoChange,
        start: ({
          sessionId,
          cwd,
          extraDirectories,
          options,
          providerSessionId,
          env = {},
          mcpServers = [],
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
            const { mode, env: modeEnv } = agent.permissionModes.apply(options.permissionMode, {
              ...process.env,
              ...env,
              ...variables,
            })
            const queue = yield* Queue.unbounded<HarnessOutput, HarnessError | Cause.Done>()
            let stoppedByIvin = false
            const agentProcess = yield* Effect.acquireRelease(
              Effect.sync(() =>
                spawnAgent(agent, cwd, {
                  ...env,
                  ...variables,
                  ...modeEnv,
                  IVIN_SESSION_ID: sessionId,
                }),
              ),
              (agentProcess) =>
                Effect.suspend(() => {
                  stoppedByIvin = true
                  return stopAgent(agentProcess, killGrace)
                }),
            )
            const failedToStart = yield* Effect.promise(() => agentProcess.started)
            if (failedToStart) {
              return yield* new HarnessError({
                message: describeExit(agent.name, failedToStart, ""),
                cause: failedToStart,
              })
            }
            void agentProcess.exited.then((exit) =>
              Queue.failCauseUnsafe(
                queue,
                Cause.fail(
                  new HarnessError({
                    message: describeExit(agent.name, exit, agentProcess.stderr(), {
                      stoppedByIvin,
                    }),
                    cause: exit,
                  }),
                ),
              ),
            )

            const turnOpening = makeTurnOpening()
            const emit = (outputs: readonly HarnessOutput[]) => {
              for (const output of outputs) {
                turnOpening.observe(output)
                Queue.offerUnsafe(queue, output)
              }
            }
            // The agent counts its requests from 0 in each process; a stale answer must not reach the next run's request.
            const requestPrefix = `${randomUUID()}:`
            const decoder = acpDecoder(
              requestPrefix,
              agent.tasks,
              mcpServers,
              agent.thoughtsHeadSteps,
            )
            let quietTimer: NodeJS.Timeout | undefined
            const settleOwnTurn = () => {
              clearTimeout(quietTimer)
              if (!decoder.ownTurn()) return
              quietTimer = setTimeout(() => {
                emit(decoder.endOwnTurn())
                settleOwnTurn()
              }, ownTurnQuietMs)
            }
            const stoppedCommands = new Set<string>()
            let commandPoll: NodeJS.Timeout | undefined
            // Messages still arrive while the agent stops, after the finalizer cleared the poll.
            let closing = false
            const pollCommands = () => {
              for (const { taskId, pid } of decoder.runningCommands())
                if (!isAlive(pid))
                  emit(
                    decoder.commandEnded(
                      taskId,
                      stoppedCommands.has(taskId) ? "stopped" : "completed",
                    ),
                  )
              syncCommandPoll()
            }
            // Ticks only while a command with a PID runs.
            const syncCommandPoll = () => {
              const running = !closing && decoder.runningCommands().length > 0
              if (running && commandPoll === undefined)
                commandPoll = setInterval(pollCommands, commandPollMs)
              else if (!running && commandPoll !== undefined) {
                clearInterval(commandPoll)
                commandPoll = undefined
              }
            }
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                closing = true
                clearTimeout(quietTimer)
                clearInterval(commandPoll)
              }),
            )
            const permissions = new Map<string, { id: number | string; params: unknown }>()
            const questions = new Map<string, { id: number | string; form: ElicitationForm }>()
            // session/load replays the conversation as updates, which the transcript already holds.
            let replaying = false
            const replayed = replayLog()
            // A new conversation that took over is stored only once the agent took the prompt carrying the history.
            let handoff: {
              readonly sessionId: string
              readonly history: boolean
              armed: boolean
            } | null = null
            const handOver = (message: {
              readonly method?: string
              readonly params?: unknown
              readonly result?: unknown
            }) => {
              if (handoff === null || !handoff.armed) return
              const took =
                (message.method === "session/update" &&
                  field(message.params, "sessionId") === handoff.sessionId &&
                  TURN_UPDATES.has(
                    field(field(message.params, "update"), "sessionUpdate") as string,
                  )) ||
                field(message.result, "stopReason") !== undefined
              if (!took) return
              // The id first: a crash between the two must not leave a folder line for a switch that was not stored.
              emit([
                { type: "provider_session", providerSessionId: handoff.sessionId },
                { type: "conversation_restarted", history: handoff.history },
              ])
              handoff = null
            }
            const rpc = rpcConnection(agentProcess.child.stdin, agentProcess.child.stdout, {
              onMessage: (side, message, line) => {
                if (replaying && side === "agent" && message.method === "session/update") {
                  replayed.record(field(message.params, "update"))
                  return
                }
                // After the replay check: replayed history would decode as new events.
                record?.(`{"from":"${side}","message":${line}}`)
                if (side === "agent") handOver(message)
                const outputs = decoder[side](message)
                for (const output of outputs)
                  if (output.type === "tool_call" && agent.toolKinds[output.name] === undefined)
                    learnedKinds.set(
                      output.name,
                      toolKindOfAcp(field(output.raw, "kind") as string),
                    )
                emit(outputs)
                syncCommandPoll()
                // A subagent's updates say nothing of the session's own turn.
                if (side === "agent" && message.method === "session/update") settleOwnTurn()
              },
              onNotification: (method, params) => {
                const commands = method === "session/update" ? commandsOfUpdate(params) : null
                if (commands)
                  commandsByFolders.set(
                    commandsByFolders.keyOf(cwd, extraDirectories, variables),
                    commands,
                  )
              },
              onClosed: (cause) =>
                Queue.failCauseUnsafe(
                  queue,
                  Cause.fail(
                    new HarnessError({ message: `Could not write to ${agent.name}`, cause }),
                  ),
                ),
              onRequest: (id, method, params) => {
                if (
                  method === "session/request_permission" &&
                  asksForServerTool(params, mcpServers)
                )
                  rpc.respond(id, permissionOutcome(params, true))
                else if (method === "session/request_permission")
                  permissions.set(`${requestPrefix}${id}`, { id, params })
                else if (method === "elicitation/create") {
                  const form = elicitationForm(params)
                  if (form === null) rpc.respond(id, DECLINED_ELICITATION)
                  else questions.set(`${requestPrefix}${id}`, { id, form })
                } else rpc.respondError(id, METHOD_NOT_FOUND, `ivin does not answer ${method}`)
              },
            })
            const call = (method: string, params: unknown) =>
              Effect.tryPromise({
                try: () => rpc.request(method, params),
                catch: (cause) => {
                  const friendly =
                    cause instanceof RpcError
                      ? (agent.describeError?.({ code: cause.code, message: cause.message }) ??
                        null)
                      : null
                  return new HarnessError({
                    message: friendly ?? `${agent.name} refused ${method}: ${messageOf(cause)}`,
                    cause,
                  })
                },
              }).pipe(
                Effect.timeoutOrElse({
                  duration: START_CALL_TIMEOUT,
                  orElse: () =>
                    Effect.fail(
                      new HarnessError({
                        message: `${agent.name} did not answer ${method} in time`,
                      }),
                    ),
                }),
              )

            const capabilities = capabilitiesOf(
              yield* call("initialize", initializeParams(agent.tasks?.clientMeta)),
            )
            const params = sessionParams(cwd, extraDirectories, capabilities, mcpServers)
            const load = (sessionId: string, folder: string, keep: boolean) =>
              Effect.acquireUseRelease(
                Effect.sync(() => {
                  replaying = true
                  replayed.open(keep)
                }),
                () =>
                  call("session/load", {
                    ...sessionParams(folder, extraDirectories, capabilities, mcpServers),
                    sessionId,
                  }),
                () => Effect.sync(() => (replaying = false)),
              )
            const folderOf = (sessionId: string) =>
              Effect.gen(function* () {
                let cursor: string | null = null
                for (let page = 0; page < LISTED_PAGES; page++) {
                  const found = folderInPage(
                    yield* call("session/list", cursor === null ? {} : { cursor }),
                    sessionId,
                  )
                  if ("folder" in found) return found.folder
                  if (found.next === null) return null
                  cursor = found.next
                }
                return null
              })
            // The text the next prompt starts with, when a new conversation took over from one the agent refused here.
            let continuation: string | null = null
            // A failed read keeps the stored conversation, so the next message tries again; a deleted folder or an unlisted session has no history to read.
            const startOver = (previousSessionId: string) =>
              Effect.gen(function* () {
                const from = capabilities.listSessions ? yield* folderOf(previousSessionId) : null
                const history =
                  from !== null && capabilities.loadSession && existsSync(from)
                    ? yield* load(previousSessionId, from, true).pipe(
                        Effect.map(() => historyText(replayed.take())),
                      )
                    : ""
                const opened = yield* call("session/new", params)
                const openedId = field(opened, "sessionId")
                if (typeof openedId !== "string")
                  return yield* new HarnessError({ message: `${agent.name} opened no session` })
                continuation = continuationText({ previousSessionId, from, to: cwd, history })
                handoff = { sessionId: openedId, history: history !== "", armed: false }
                return opened
              })
            const refusedHere = (error: HarnessError) =>
              error.cause instanceof RpcError && agent.refusesOtherFolder(error.cause)
            const opened =
              providerSessionId !== null && (capabilities.resume || capabilities.loadSession)
                ? yield* (
                    capabilities.resume
                      ? call("session/resume", { ...params, sessionId: providerSessionId })
                      : load(providerSessionId, cwd, false)
                  ).pipe(Effect.catchIf(refusedHere, () => startOver(providerSessionId)))
                : // An agent that cannot resume starts the conversation over.
                  yield* call("session/new", params)
            // session/resume and session/load answer without the id they were given.
            const openedId = field(opened, "sessionId")
            const session = typeof openedId === "string" ? openedId : providerSessionId
            if (session === null) {
              return yield* new HarnessError({ message: `${agent.name} opened no session` })
            }
            if (handoff === null) emit([{ type: "provider_session", providerSessionId: session }])
            // A resumed conversation is the user's: only one this run opened is deleted.
            if (!persist && providerSessionId === null && capabilities.deleteSession)
              yield* Effect.addFinalizer(() =>
                call("session/delete", { sessionId: session }).pipe(
                  Effect.timeout("2 seconds"),
                  Effect.ignore,
                ),
              )
            const watch = persist
              ? agent.watchTasks?.(
                  session,
                  (notice) => {
                    const outputs = decoder.notice(
                      notice.type === "ended" && stoppedCommands.has(notice.session)
                        ? { ...notice, outcome: "stopped" }
                        : notice,
                    )
                    emit(outputs)
                    syncCommandPoll()
                    return outputs.length > 0
                  },
                  agentProcess.child.pid,
                )
              : undefined
            if (watch) yield* Effect.addFinalizer(() => Effect.sync(watch.stop))

            let configOptions = configOptionsOf(opened) ?? []
            const setOption = (category: ConfigCategory, value: string) =>
              Effect.gen(function* () {
                const change = configChange(configOptions, category, value)
                if (change === null) return
                const answer = yield* call("session/set_config_option", {
                  sessionId: session,
                  ...change,
                })
                configOptions = configOptionsOf(answer) ?? configOptions
              })
            yield* setOption("model", options.model)
            const model = currentValue(configOptions, "model")
            const effort =
              agent.sessionEffort && model !== null
                ? yield* agent.sessionEffort(options.effort, model, processEnv(variables))
                : options.effort
            // An effort the model does not offer must not keep the one a resumed session had.
            const offered = offeredValues(configOptions, "thought_level").some(
              (value) => value.value === effort,
            )
            yield* setOption("thought_level", offered ? effort : options.effort)
            yield* setOption("mode", mode)

            let prompting = false
            const queued: UserMessage[] = []
            const prompt = (messages: readonly UserMessage[]) => {
              prompting = true
              // A message the server already recorded ignores its read; one sent as a turn ended needs it.
              emit(messages.map((message) => ({ type: "message_read", messageId: message.id })))
              const carried = continuation
              continuation = null
              if (carried !== null && handoff !== null) handoff.armed = true
              // An agent-only block: a slash command in the user's text still starts the visible text.
              const lead =
                carried === null
                  ? []
                  : [{ type: "text", text: carried, annotations: { audience: ["assistant"] } }]
              void rpc
                .request("session/prompt", {
                  sessionId: session,
                  prompt: [...lead, ...promptBlocks(messages, capabilities.images)],
                })
                .then(
                  () => true,
                  // An error answer is a failed turn the decoder reports; a closed connection ends the events.
                  (error: unknown) => error instanceof RpcError && error.code !== null,
                )
                .then((answered) => {
                  prompting = false
                  // The agent never took the history: the next prompt carries it again.
                  if (carried !== null && handoff !== null) {
                    continuation = carried
                    handoff.armed = false
                  }
                  // Queued messages stay pending, so the server gives them back when the run ends.
                  if (answered && queued.length > 0) prompt(queued.splice(0))
                })
            }

            // Answered as cancelled by an interrupt, which the user may still answer before its unanswered event lands.
            const cancelled = new Set<string>()
            const run: HarnessRun = {
              events: Stream.fromQueue(queue),
              send: (message) =>
                Effect.sync(() => {
                  if (prompting) queued.push(message)
                  else prompt([message])
                }),
              respond: (answer) =>
                Effect.suspend(() => {
                  const { requestId } = answer
                  const permission = permissions.get(requestId)
                  const question = questions.get(requestId)
                  if (permission && "allow" in answer) {
                    permissions.delete(requestId)
                    rpc.respond(permission.id, permissionOutcome(permission.params, answer.allow))
                    return Effect.void
                  }
                  if (question && "answers" in answer) {
                    questions.delete(requestId)
                    rpc.respond(question.id, elicitationAnswer(question.form, answer.answers))
                    return Effect.void
                  }
                  if (!permission && !question && cancelled.has(requestId)) return Effect.void
                  return Effect.fail(
                    new HarnessError({ message: `No request is open for ${requestId}` }),
                  )
                }),
              interrupt: (turn) =>
                Effect.sync(() => {
                  if (!turnOpening.stops(turn)) return
                  rpc.notify("session/cancel", { sessionId: session })
                  // ACP asks the client to answer what is still open with a cancelled outcome.
                  for (const [requestId, open] of permissions) {
                    rpc.respond(open.id, CANCELLED_OUTCOME)
                    cancelled.add(requestId)
                    emit([{ type: "request_unanswered", requestId, raw: null }])
                  }
                  permissions.clear()
                  for (const [requestId, open] of questions) {
                    rpc.respond(open.id, CANCELLED_ELICITATION)
                    cancelled.add(requestId)
                    emit([{ type: "request_unanswered", requestId, raw: null }])
                  }
                  questions.clear()
                }),
              stopTask: (taskId) =>
                Effect.sync(() => {
                  const command = decoder.runningCommands().find((task) => task.taskId === taskId)
                  if (command !== undefined) {
                    stoppedCommands.add(taskId)
                    signalCommand(command.pid)
                    return
                  }
                  if (decoder.taskKind(taskId) === "command" && watch?.groupsOf) {
                    void watch.groupsOf(taskId).then((groups) => {
                      if (groups === null) return
                      stoppedCommands.add(taskId)
                      for (const group of groups) signalGroup(group, "SIGTERM")
                      // With no process left to signal, no end will come from the agent.
                      if (groups.length === 0) emit(decoder.commandEnded(taskId, "stopped"))
                    })
                    return
                  }
                  // Closing a subagent's session interrupts it; the agent then reports its end.
                  if (decoder.taskKind(taskId) === "agent" && capabilities.closeSession)
                    void rpc
                      .request("session/close", { sessionId: taskId })
                      .then(() => {
                        if (agent.tasks?.closeEndsSilently)
                          emit(decoder.commandEnded(taskId, "stopped"))
                      })
                      .catch(() => {})
                }),
              withdraw: (messageId) =>
                Effect.sync(() => {
                  const at = queued.findIndex((message) => message.id === messageId)
                  if (at !== -1) queued.splice(at, 1)
                  return at !== -1
                }),
            }
            return run
          }),
      })
    }),
  )
