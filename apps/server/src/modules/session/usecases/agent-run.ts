import type { Harness, PendingMessage, RunOptions, Session } from "@ivin/contracts/session"
import type { HarnessEvent, HarnessOutput, PluginApproval } from "@ivin/contracts/transcript"
import { extraDirectoriesOf } from "./extra-directories.ts"
import { HarnessError, Harnesses, type RequestAnswer } from "@ivin/harness"
import { Cause, Effect, Exit, Fiber, Option, Scope, Stream } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { guarded, logError } from "../../log/usecases/log-error.ts"
import { type FirstTurn, firstTurnOutcome, runOptionsOf } from "../rules/run-options.ts"
import { agentToolNames, builtInAgentTools } from "@ivin/contracts/agent-tool"
import { ivinMcpServers } from "../rules/ivin-mcp-server.ts"
import { type UserMessage, agentTextOf, userMessageEvent } from "../rules/user-message.ts"
import { followAgentWorktree } from "./follow-agent-worktree.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionRecordings } from "./session-recordings.ts"
import { setSessionStatus } from "./session-status.ts"
import { SessionStore } from "./session-store.ts"
import type { TranscriptWriter } from "./transcript-writer.ts"

export interface AgentRun {
  readonly harness: Harness
  readonly cwd: string
  readonly options: RunOptions
  readonly busy: () => boolean
  readonly turn: () => number
  // The chain depth of the message that opened the current or last turn; 0 for one the user typed.
  readonly chainDepth: () => number
  readonly hasTasks: () => boolean
  // The prompt of the current turn while the agent has only thought and written; null otherwise.
  readonly droppable: () => UserMessage | PendingMessage | null
  // The end of a running background command's output, as the agent writes it; null with no such task.
  readonly taskOutput: (taskId: string) => Effect.Effect<string | null>
  // Stops one background task; the agent reports its end like any other.
  readonly stopTask: (taskId: string) => Effect.Effect<void>
  readonly record: (event: HarnessEvent) => Effect.Effect<void>
  // Starts a turn with the message; a harness failure ends the run and fails the session.
  readonly start: (message: UserMessage) => Effect.Effect<void>
  // Hands the agent a message during its turn; a harness failure ends the run and fails the session.
  readonly steer: (message: UserMessage) => Effect.Effect<void>
  // False when the agent already read the message.
  readonly withdraw: (messageId: string) => Effect.Effect<boolean, HarnessError>
  // False when no request of the answer's kind is open under its id.
  readonly answer: (answer: RequestAnswer) => Effect.Effect<boolean>
  // An approval a plugin asks for: the id of the choice picked, or null when the turn ends first.
  readonly ask: (request: PluginApproval) => Effect.Effect<string | null>
  readonly interrupt: Effect.Effect<void>
  // Removes the run and stops recording what the agent emits; its process lives until `end`.
  readonly detach: Effect.Effect<void>
  readonly end: Effect.Effect<void>
  readonly stop: Effect.Effect<void>
  readonly stopInterrupted: Effect.Effect<void>
  // Ends the run, then records the error and fails the session.
  readonly fail: (error: HarnessError) => Effect.Effect<void>
}

export interface AgentRunHooks {
  readonly promptSuggestions: Effect.Effect<boolean>
  readonly thinkingText: Effect.Effect<boolean>
  readonly turnEnded: (run: AgentRun) => Effect.Effect<void>
  // Runs first when the run ends, whatever ends it.
  readonly ended: (run: AgentRun) => Effect.Effect<void>
}

// What the agent may do in a turn that can still be dropped: anything else has effects or other messages.
const KEEPS_TURN_DROPPABLE = new Set<HarnessOutput["type"]>([
  "delta",
  "assistant_text",
  "thinking",
  "status",
  "context",
  "provider_session",
  "message_read",
  "prompt_suggestion",
])

const keepsTurnDroppable = (output: HarnessOutput) =>
  KEEPS_TURN_DROPPABLE.has(output.type) && !(output.type === "status" && output.status === "idle")

export const runFailed = new HarnessError({ message: "ivin failed while running the agent" })

export const settleFirstTurn = (sessionId: string, options: RunOptions, firstTurn: FirstTurn) =>
  Effect.gen(function* () {
    const sessions = yield* SessionStore
    const outcome = firstTurnOutcome(
      firstTurn.error === null ? null : yield* sessions.confirmedRunOptions(sessionId),
      options,
      firstTurn,
    )
    if (outcome.type === "confirmed") {
      yield* sessions.setConfirmedRunOptions(sessionId, options)
    } else if (outcome.type === "relaunchFailure") {
      yield* sessions.setRelaunchFailure(sessionId, outcome.failure)
      yield* (yield* SessionFeed).publish(sessionId)
    }
  })

// The agent never started, so the message that would have started it is stored with the failure.
export const recordFailedStart = (
  session: Session,
  writer: TranscriptWriter,
  message: UserMessage,
  error: HarnessError,
) =>
  writer.record(userMessageEvent(message), message.id).pipe(
    Effect.andThen(
      settleFirstTurn(session.id, runOptionsOf(session), {
        message: message.text,
        error: error.message,
      }),
    ),
    Effect.andThen(writer.fail(error)),
  )

export const startAgentRun = (session: Session, writer: TranscriptWriter, hooks: AgentRunHooks) =>
  Effect.gen(function* () {
    const scope = yield* Scope.make()
    return yield* buildRun(session, writer, hooks, scope).pipe(
      Effect.onError(() => Scope.close(scope, Exit.void)),
    )
  })

const buildRun = (
  session: Session,
  writer: TranscriptWriter,
  hooks: AgentRunHooks,
  scope: Scope.Closeable,
) =>
  Effect.gen(function* () {
    const provider = (yield* Harnesses).of(session.harness)
    if (provider === null) {
      return yield* new HarnessError({ message: `This ivin runs no ${session.harness} harness.` })
    }
    const sessions = yield* SessionStore
    const context = yield* Effect.context<SessionStore | SessionFeed>()
    const setStatus = (...args: Parameters<typeof setSessionStatus>) =>
      setSessionStatus(...args).pipe(Effect.provideContext(context))

    const storedProviderSessionId = yield* sessions.providerSessionId(session.id)
    let droppedTurn = yield* sessions.droppedTurn(session.id)
    const options = runOptionsOf(session)
    const bridge = yield* PluginBridge
    const spawn = yield* bridge.beforeSpawn(session.id, session.harness)
    const agentTools = [...builtInAgentTools, ...agentToolNames(yield* bridge.listCommands).keys()]
    for (const warning of spawn.warnings)
      yield* writer.record({ type: "error", message: warning, raw: null })
    const recordings = yield* SessionRecordings
    yield* recordings.prune
    const harness = yield* provider
      .start({
        sessionId: session.id,
        cwd: session.workingFolder,
        extraDirectories: yield* extraDirectoriesOf(session),
        options,
        providerSessionId: storedProviderSessionId,
        dropTurn: droppedTurn,
        env: spawn.env,
        mcpServers: ivinMcpServers(session.id, agentTools),
        promptSuggestions: yield* hooks.promptSuggestions,
        thinkingText: yield* hooks.thinkingText,
        record: (line) => recordings.append(session.id, line),
      })
      .pipe(Scope.provide(scope))

    const follower = yield* followAgentWorktree(session, writer.record, provider.toolActivity)

    let providerSessionId = storedProviderSessionId
    // The file each running task writes its output to, until the run ends.
    const taskFiles = new Map<string, string>()
    let busy = false
    let turn = session.turn
    let chainDepth = 0
    // Null for a turn the agent opened itself, named instead by the last message read before it.
    let opening: string | null = null
    let openedAfter: string | null = null
    let lastRead: string | null = null
    // Sent while idle: it opens the next turn, which the agent may report before reading it.
    let nextOpening: string | null = null
    let started = false
    let turnEndedSinceLastMessage = false
    let droppable: UserMessage | PendingMessage | null = null
    const forgetDroppedTurn = Effect.suspend(() => {
      if (droppedTurn === null) return Effect.void
      droppedTurn = null
      return sessions.setDroppedTurn(session.id, null)
    })
    let firstTurn: { readonly message: string; error: string | null } | null = null
    const endFirstTurn = Effect.suspend(() => {
      const first = firstTurn
      if (first === null) return Effect.void
      firstTurn = null
      return settleFirstTurn(session.id, options, first).pipe(Effect.provideContext(context))
    })

    let listening: Fiber.Fiber<void, HarnessError> | undefined
    const detach = Effect.suspend(() =>
      hooks.ended(run).pipe(Effect.andThen(listening ? Fiber.interrupt(listening) : Effect.void)),
    )
    const end: Effect.Effect<void> = Effect.suspend(() =>
      // Not `detach`: the listening fiber itself ends the run, and would wait on its own end.
      hooks
        .ended(run)
        .pipe(
          Effect.andThen(guarded("stop agent", Scope.close(scope, Exit.void))),
          Effect.andThen(guarded("close open requests", writer.closeRequests)),
          Effect.andThen(guarded("publish last activity", writer.closeActivity)),
          Effect.andThen(
            guarded("move pending messages to unread", sessions.markPendingUnread(session.id)),
          ),
        ),
    )
    // A caller that stops waiting must not leave the agent stopped and the session working.
    const stop = end.pipe(
      Effect.andThen(guarded("set idle status", setStatus(session.id, "idle"))),
      Effect.uninterruptible,
    )
    const fail = (error: HarnessError) =>
      end.pipe(Effect.andThen(writer.fail(error)), Effect.uninterruptible)
    const publish = SessionFeed.use((feed) => feed.publish(session.id)).pipe(
      Effect.provideContext(context),
    )
    const suggest = (text: string) =>
      Effect.gen(function* () {
        if (busy || !turnEndedSinceLastMessage || !(yield* hooks.promptSuggestions)) return
        if ((yield* sessions.pendingMessages(session.id)).length > 0) return
        yield* sessions.setPromptSuggestion(session.id, text)
        yield* publish
      })
    // Reads the store, since a suggestion may outlive the run that took it.
    const clearSuggestion = Effect.gen(function* () {
      if ((yield* sessions.findById(session.id))?.promptSuggestion == null) return
      yield* sessions.setPromptSuggestion(session.id, null)
      yield* publish
    })
    const send = (message: UserMessage) =>
      Effect.suspend(() => {
        if (!started) firstTurn = { message: message.text, error: null }
        started = true
        turnEndedSinceLastMessage = false
        return clearSuggestion.pipe(
          Effect.andThen(harness.send({ ...message, text: agentTextOf(message) })),
        )
      }).pipe(Effect.catchTag("HarnessError", fail))

    const run: AgentRun = {
      harness: session.harness,
      cwd: session.workingFolder,
      options,
      busy: () => busy,
      turn: () => turn,
      chainDepth: () => chainDepth,
      hasTasks: writer.hasOpenTasks,
      droppable: () => droppable,
      taskOutput: (taskId) =>
        Effect.suspend(() => {
          const path = taskFiles.get(taskId)
          return path === undefined ? Effect.succeed(null) : provider.readTaskOutput(path)
        }),
      stopTask: harness.stopTask,
      record: (event) => writer.record(event),
      start: (message) =>
        Effect.gen(function* () {
          // Mid-turn, a worktree the agent just made would be taken for one that was already there.
          if (!busy) yield* follower.turnStarted
          if (!busy) {
            droppable = message
            opening = message.id
            nextOpening = message.id
            chainDepth = message.chainDepth ?? 0
          }
          yield* writer.record(userMessageEvent(message), message.id)
          yield* send(message)
        }),
      steer: send,
      withdraw: harness.withdraw,
      answer: (answer) =>
        writer.decide(answer, busy).pipe(
          Effect.tap((asker) =>
            asker === "agent"
              ? harness.respond(answer).pipe(Effect.catchTag("HarnessError", fail))
              : Effect.void,
          ),
          Effect.map((asker) => asker !== null),
        ),
      // A background task may call a tool once the turn has ended.
      ask: (request) =>
        writer.ask(
          request,
          () => busy || writer.hasOpenTasks(),
          () => busy,
        ),
      interrupt: Effect.suspend(() =>
        harness.interrupt(opening === null ? { after: openedAfter } : { openedBy: opening }),
      ),
      detach,
      end,
      stop,
      stopInterrupted: guarded(
        "record interruption",
        writer.record({ type: "interruption", raw: null }),
      ).pipe(Effect.andThen(stop), Effect.uninterruptible),
      fail,
    }

    const readMessage = (messageId: string) =>
      Effect.gen(function* () {
        const message = yield* sessions.takePendingMessage(session.id, messageId)
        if (message === null) return
        const steer = busy
        droppable = steer ? null : message
        busy = true
        if (!steer) {
          turn += 1
          chainDepth = message.chainDepth ?? 0
          opening = message.id
          nextOpening = null
          yield* sessions.setTurn(session.id, turn)
          yield* follower.turnStarted
        }
        yield* writer.record(userMessageEvent(message, steer), message.id)
        if (!steer) yield* clearSuggestion
        if (!steer) yield* setStatus(session.id, "working")
      })
    const endedTask = (output: Extract<HarnessOutput, { type: "task_ended" }>) =>
      Effect.gen(function* () {
        const task = writer.openTask(output.taskId)
        // A notification for a task this run never listed, such as a foreground subagent.
        if (task === undefined) return
        const path = taskFiles.get(output.taskId)
        taskFiles.delete(output.taskId)
        const final =
          task.kind === "command" && path !== undefined
            ? yield* provider.readTaskOutput(path)
            : null
        yield* writer.record({ ...output, output: final })
        yield* writer.afterTaskEnded(busy)
      })
    const handle = (output: HarnessOutput) => {
      if (!keepsTurnDroppable(output)) droppable = null
      if (output.type === "message_read") {
        lastRead = output.messageId
        return forgetDroppedTurn.pipe(Effect.andThen(readMessage(output.messageId)))
      }
      if (output.type === "delta") return writer.stream(output)
      if (output.type === "task_output_file") {
        taskFiles.set(output.taskId, output.path)
        return Effect.void
      }
      if (output.type === "task_ended") return endedTask(output)
      if ("parentToolCallId" in output && output.parentToolCallId !== undefined) {
        return writer.record(output)
      }
      if (output.type === "task_started") {
        return writer.record(output).pipe(Effect.andThen(writer.afterTaskStarted(busy)))
      }
      if (output.type === "prompt_suggestion") return suggest(output.text)
      if (output.type === "conversation_restarted")
        return writer.record({
          type: "working_folder",
          path: session.workingFolder,
          inWorktree: session.inWorktree,
          branch: session.branch,
          cause: output.history ? "new_conversation" : "new_conversation_without_history",
          // The warning is for the worktrees ivin creates under .worktrees/.
          worktreesIgnored: true,
          raw: null,
        })
      if (output.type === "provider_session") {
        if (output.providerSessionId === providerSessionId) return Effect.void
        providerSessionId = output.providerSessionId
        return sessions
          .setProviderSessionId(session.id, session.harness, output.providerSessionId)
          .pipe(
            Effect.andThen(SessionFeed.use((feed) => feed.publish(session.id))),
            Effect.provideContext(context),
          )
      }
      // A compaction can open a turn with no running status, and the agent queues what it is sent meanwhile.
      const opensTurn =
        !busy &&
        (output.type === "compaction_started" ||
          (output.type === "status" && output.status === "running"))
      if (opensTurn) {
        turn += 1
        opening = nextOpening
        openedAfter = lastRead
        nextOpening = null
      }
      if (output.type === "compaction_started") busy = true
      if (output.type === "status") {
        busy = output.status === "running"
        if (output.status === "idle") turnEndedSinceLastMessage = true
      }
      if (output.type === "error" && firstTurn !== null) firstTurn.error ??= output.message
      const turnEnded = output.type === "status" && output.status === "idle"
      const turnStarted = output.type === "status" && output.status === "running"
      // A running status publishes the turn with the working status; a compaction sets none.
      const savedTurn = opensTurn
        ? sessions
            .setTurn(session.id, turn)
            .pipe(Effect.andThen(output.type === "compaction_started" ? publish : Effect.void))
        : Effect.void
      return savedTurn.pipe(
        Effect.andThen(turnEnded ? endFirstTurn : turnStarted ? clearSuggestion : Effect.void),
        Effect.andThen(writer.record(output)),
        Effect.andThen(output.type === "status" ? writer.turnStatus(output.status) : Effect.void),
        Effect.andThen(follower.observe(output)),
        Effect.andThen(turnEnded ? hooks.turnEnded(run) : Effect.void),
      )
    }

    // The run's only exit path: it must never take the session lock, which `stop` holds while closing the run.
    listening = yield* Stream.runForEach(harness.events, handle).pipe(
      Effect.onExit((exit) => {
        if (Exit.isSuccess(exit)) {
          return stop
        }
        // The scope closing, which `end` already does, interrupts this fiber.
        if (Cause.hasInterruptsOnly(exit.cause)) return Effect.void
        const failure = Cause.findErrorOption(exit.cause)
        const error = Option.isSome(failure) ? failure.value : runFailed
        return Effect.suspend(() => {
          if (firstTurn !== null) firstTurn.error ??= error.message
          return Option.isNone(failure)
            ? logError("harness run", Cause.squash(exit.cause))
            : Effect.void
        }).pipe(
          Effect.andThen(guarded("end first turn", endFirstTurn)),
          Effect.andThen(fail(error)),
        )
      }),
      Effect.forkIn(scope),
    )

    return run
  })
