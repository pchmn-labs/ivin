import type { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { ProjectNotTrusted } from "@ivin/contracts/project"
import {
  ApprovalNotOpen,
  MessageNotWithdrawn,
  QuestionNotOpen,
  SessionNotFound,
  type PendingMessage,
  type Session,
} from "@ivin/contracts/session"
import type { HarnessEvent, PluginApproval } from "@ivin/contracts/transcript"
import {
  type Harnesses,
  type ApprovalDecision,
  type QuestionAnswers,
  type RequestAnswer,
} from "@ivin/harness"
import { Cause, Context, Duration, Effect, Layer, Semaphore } from "effect"
import { guarded, logFailure } from "../../log/usecases/log-error.ts"
import { sessionFolderTrusted } from "./session-trust.ts"
import type { ProjectStore } from "../../project/usecases/project-store.ts"
import type { ProjectTrust } from "../../project/usecases/project-trust.ts"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { ItemFeed } from "../../transcript/usecases/item-feed.ts"
import { TranscriptStore } from "../../transcript/usecases/transcript-store.ts"
import type { Git } from "../../worktree/usecases/git.ts"
import { runOptionsOf, sameRunOptions } from "../rules/run-options.ts"
import { type UserMessage, unsent } from "../rules/user-message.ts"
import { type AgentRun, recordFailedStart, runFailed, startAgentRun } from "./agent-run.ts"
import { makeIdleStop } from "./idle-stop.ts"
import { SessionFeed } from "./session-feed.ts"
import { setSessionStatus } from "./session-status.ts"
import { SessionStore } from "./session-store.ts"
import type { SessionTerminals } from "./session-terminals.ts"
import {
  closeRequestsLeftOpen,
  openTranscriptWriter,
  type TranscriptWriter,
} from "./transcript-writer.ts"

export class SessionRuns extends Context.Service<
  SessionRuns,
  {
    // A harness failure is stored in the transcript and fails the session, never the effect.
    // Fails with `SessionNotFound` when the session was deleted or archived since `session` was read.
    readonly send: (
      session: Session,
      message: UserMessage,
    ) => Effect.Effect<void, SessionNotFound | ProjectNotTrusted>
    // Fails with `ApprovalNotOpen` when the request is not pending; a harness failure fails the session.
    readonly answerApproval: (
      session: Session,
      answer: ApprovalDecision,
    ) => Effect.Effect<void, ApprovalNotOpen>
    // Fails with `QuestionNotOpen` when the questions are not pending; a harness failure fails the session.
    readonly answerQuestion: (
      session: Session,
      answer: QuestionAnswers,
    ) => Effect.Effect<void, QuestionNotOpen>
    // No-op with no run. Gives back the pending messages, else drops the turn, else stops it;
    // with only background tasks running, stops the agent and so its tasks.
    readonly interrupt: (sessionId: string, turn: number | undefined) => Effect.Effect<void>
    // No-op with no run or no such listed task; else records the stop, then asks the agent.
    readonly stopTask: (sessionId: string, taskId: string) => Effect.Effect<void>
    // Stops the turn so the agent takes the pending messages as the next one; no-op without any.
    readonly sendNow: (sessionId: string) => Effect.Effect<void>
    // No-op when the message is not pending; one the agent read first stays pending until its read arrives.
    readonly withdraw: (
      sessionId: string,
      messageId: string,
    ) => Effect.Effect<void, MessageNotWithdrawn>
    // No-op with no run.
    readonly stop: (sessionId: string) => Effect.Effect<void>
    // Stops the run, then runs `effect`, all before any other turn of the session starts.
    readonly close: <A, E, R>(
      sessionId: string,
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E, R>
    // Runs `effect` before any other turn of the session starts, leaving a run going.
    readonly exclusive: <A, E, R>(
      sessionId: string,
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E, R>
    // The end of a running background command's output, as the agent writes it; null with no such task.
    readonly taskOutput: (sessionId: string, taskId: string) => Effect.Effect<string | null>
    // The sends of one session run one at a time, in the order they came, until the agent has the message.
    readonly inSendOrder: <A, E, R>(
      sessionId: string,
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E, R>
    // Takes the session's next place in that order before returning, and runs `effect` in it in the background.
    readonly forkInSendOrder: <R>(
      sessionId: string,
      effect: Effect.Effect<void, never, R>,
    ) => Effect.Effect<void, never, R>
    // Counts as running while `effect` runs: a message being sent before the agent starts.
    readonly starting: <A, E, R>(
      sessionId: string,
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E, R>
    // True while starting, then until the agent stops, idle between turns included.
    readonly isRunning: (sessionId: string) => Effect.Effect<boolean>
    // Appends to the transcript with or without a run.
    readonly record: (session: Session, event: HarnessEvent) => Effect.Effect<void>
    // An approval a plugin asks for while the session's turn or a background task runs: the id of the choice picked; null otherwise, or when the run ends first.
    readonly ask: (sessionId: string, request: PluginApproval) => Effect.Effect<string | null>
    // The chain depth of the message that opened the session's current or last turn; 0 with no run.
    readonly chainDepth: (sessionId: string) => Effect.Effect<number>
    // True while the session's agent works: a turn or a background task runs.
    readonly acting: (sessionId: string) => Effect.Effect<boolean>
  }
>()("ivin/server/SessionRuns") {}

interface KeyedLock {
  readonly lock: Semaphore.Semaphore
  users: number
}

// A lock is dropped once no caller holds or waits for it, so a session that went keeps none.
const keyedLocks = () => {
  const locks = new Map<string, KeyedLock>()
  const enter = (key: string) => {
    const entry = locks.get(key) ?? { lock: Semaphore.makeUnsafe(1), users: 0 }
    entry.users++
    locks.set(key, entry)
    return entry
  }
  const leave = (key: string, entry: KeyedLock) =>
    Effect.sync(() => {
      if (--entry.users === 0) locks.delete(key)
    })
  const withLock = <A, E, R>(key: string, effect: Effect.Effect<A, E, R>) =>
    Effect.suspend(() => {
      const entry = enter(key)
      return entry.lock
        .withPermits(1)(effect)
        .pipe(Effect.ensuring(leave(key, entry)))
    })
  return { enter, leave, withLock }
}

// `idleLimit` is read each time a turn ends; 0 never stops the agent.
export const layerSessionRunsWith = (
  interruptDeadline: Duration.Input,
  idleLimit: Effect.Effect<Duration.Input> = Effect.succeed(0),
  promptSuggestions: Effect.Effect<boolean> = Effect.succeed(true),
  thinkingText: Effect.Effect<boolean> = Effect.succeed(true),
) =>
  Layer.effect(SessionRuns)(
    Effect.gen(function* () {
      const context = yield* Effect.context<
        | Harnesses
        | SessionStore
        | SessionFeed
        | TranscriptStore
        | ItemFeed
        | Git
        | PluginBridge
        | ProjectStore
        | ProjectTrust
        | SessionTerminals
      >()
      const sessions = yield* SessionStore
      const sessionFeed = yield* SessionFeed
      const transcript = yield* TranscriptStore
      const itemFeed = yield* ItemFeed
      const runs = new Map<string, AgentRun>()
      const startingCount = new Map<string, number>()
      const addStarting = (sessionId: string, by: number) =>
        Effect.sync(() => {
          const count = (startingCount.get(sessionId) ?? 0) + by
          if (count === 0) startingCount.delete(sessionId)
          else startingCount.set(sessionId, count)
        })
      const layerScope = yield* Effect.scope
      const locks = keyedLocks()
      const locked = <A, E, R>(sessionId: string, effect: Effect.Effect<A, E, R>) =>
        locks.withLock(sessionId, effect)
      const sendOrder = keyedLocks()

      const openWriter = (session: Session) =>
        openTranscriptWriter(session).pipe(Effect.provideContext(context))

      // Closed together: one scope after another would add every agent's kill grace.
      yield* Effect.addFinalizer(() =>
        Effect.suspend(() =>
          Effect.forEach([...runs.values()], (run) => run.end, {
            concurrency: "unbounded",
            discard: true,
          }),
        ),
      )

      // Forked out of the run's scope: stopping closes that scope, which would interrupt this fiber mid-stop.
      const later = (
        delay: Duration.Input,
        sessionId: string,
        run: AgentRun,
        effect: Effect.Effect<void>,
      ) =>
        Effect.sleep(delay).pipe(
          Effect.andThen(
            locked(
              sessionId,
              Effect.suspend(() => (runs.get(sessionId) === run ? effect : Effect.void)),
            ),
          ),
          Effect.forkIn(layerScope),
        )

      const idleStop = yield* makeIdleStop(idleLimit, later)

      const startRun = (session: Session, writer: TranscriptWriter) =>
        startAgentRun(session, writer, {
          promptSuggestions,
          thinkingText,
          turnEnded: (run) => idleStop.start(session.id, run, writer),
          ended: (run) =>
            Effect.suspend(() => {
              if (runs.get(session.id) === run) runs.delete(session.id)
              return idleStop.cancel(run)
            }),
        }).pipe(
          Effect.provideContext(context),
          Effect.tap((run) => Effect.sync(() => runs.set(session.id, run))),
        )

      const runOf = (session: Session, message: UserMessage) =>
        Effect.suspend(() => {
          const existing = runs.get(session.id)
          // A run an interrupted first send left on the harness picked before must not take this message.
          const sameHarness = existing?.harness === session.harness
          const unchanged =
            existing?.cwd === session.workingFolder &&
            sameRunOptions(existing.options, runOptionsOf(session))
          if (existing && sameHarness && (unchanged || existing.busy()))
            return Effect.succeed(existing)
          // The session moved or changed run options since the run started: its next turn resumes with them.
          return (existing?.end ?? Effect.void).pipe(
            Effect.andThen(openWriter(session)),
            // Requests an earlier run left open, such as before runs closed theirs, die with it.
            Effect.tap((writer) => writer.closeRequests),
            Effect.flatMap((writer) =>
              startRun(session, writer).pipe(
                Effect.catchTag("HarnessError", (error) =>
                  recordFailedStart(session, writer, message, error).pipe(
                    Effect.provideContext(context),
                    Effect.as(null),
                  ),
                ),
              ),
            ),
          )
        })

      const answerRequest = <E>(session: Session, answer: RequestAnswer, notOpen: E) =>
        locked(
          session.id,
          Effect.gen(function* () {
            const run = runs.get(session.id)
            if (!run || !(yield* run.answer(answer))) return yield* Effect.fail(notOpen)
          }),
        )

      // An agent that ignores the interrupt keeps its turn; stopping it is the only way out.
      const interruptTurn = (sessionId: string, run: AgentRun) =>
        Effect.gen(function* () {
          const turn = run.turn()
          const turnOpen = run.busy()
          yield* run.interrupt
          if (!turnOpen) return
          yield* later(
            interruptDeadline,
            sessionId,
            run,
            Effect.suspend(() =>
              run.busy() && run.turn() === turn ? run.stopInterrupted : Effect.void,
            ),
          )
        })

      const withdraw = (sessionId: string, run: AgentRun, messageId: string) =>
        Effect.gen(function* () {
          const withdrawn = yield* run.withdraw(messageId).pipe(
            Effect.tapError((error) => logFailure("withdraw message", Cause.fail(error))),
            Effect.mapError(() => new MessageNotWithdrawn({ sessionId, messageId })),
          )
          if (!withdrawn) return false
          yield* sessions.markPendingMessageUnread(sessionId, messageId)
          yield* sessionFeed.publish(sessionId)
          return true
        })

      // False when the agent had already read every one.
      const withdrawAll = (sessionId: string, run: AgentRun, pending: readonly PendingMessage[]) =>
        Effect.forEach(pending, (message) =>
          withdraw(sessionId, run, message.id).pipe(
            Effect.catchTag("MessageNotWithdrawn", () => Effect.succeed(false)),
          ),
        )

      const dropTurn = (sessionId: string, run: AgentRun, prompt: UserMessage | PendingMessage) =>
        Effect.gen(function* () {
          yield* run.detach
          const position = yield* transcript.dropTurn(sessionId, prompt.id)
          if (position !== null) yield* itemFeed.publish({ type: "truncate", sessionId, position })
          // An earlier drop the agent has not gone past yet already leaves this prompt out.
          if ((yield* sessions.droppedTurn(sessionId)) === null)
            yield* sessions.setDroppedTurn(sessionId, prompt.id)
          yield* sessions.addUnreadMessage(sessionId, unsent(prompt))
          yield* setSessionStatus(sessionId, "idle").pipe(Effect.provideContext(context))
          yield* run.end
          // A caller that stops waiting must not leave the session working with its agent stopped.
        }).pipe(Effect.uninterruptible)

      // Closing the run's scope also interrupts the fiber that would have set the status.
      const stopRun = (sessionId: string) =>
        Effect.suspend(() => runs.get(sessionId)?.stop ?? Effect.void)

      yield* closeRequestsLeftOpen(yield* sessions.resetRunning).pipe(
        Effect.provideContext(context),
      )

      return {
        send: (given, message) =>
          locked(
            given.id,
            Effect.gen(function* () {
              const session = yield* sessions.findById(given.id)
              if (!session || session.archivedAt !== null) {
                return yield* new SessionNotFound({ sessionId: given.id })
              }
              if (!(yield* sessionFolderTrusted(session).pipe(Effect.provideContext(context))))
                return yield* new ProjectNotTrusted({ path: session.workingFolder })
              // Only once the message is accepted, so a refused send keeps the text not sent.
              if (session.firstMessageFailure !== null)
                yield* sessions.setFirstMessageFailure(session.id, null)
              const working = runs.get(session.id)
              if (working?.busy()) {
                yield* sessions.addPendingMessage(session.id, unsent(message))
                yield* sessionFeed.publish(session.id)
                return yield* working.steer(message)
              }
              yield* setSessionStatus(session.id, "working")
              yield* Effect.gen(function* () {
                const run = yield* runOf(session, message)
                if (run) yield* run.start(message)
              }).pipe(
                Effect.onError((cause) => {
                  if (Cause.hasInterruptsOnly(cause)) return Effect.void
                  const run = runs.get(session.id)
                  return logFailure("send message", cause).pipe(
                    Effect.andThen(
                      run
                        ? run.fail(runFailed)
                        : guarded("set failed status", setSessionStatus(session.id, "failed")),
                    ),
                  )
                }),
              )
            }).pipe(Effect.provideContext(context)),
          ),
        answerApproval: (session, answer) =>
          answerRequest(
            session,
            answer,
            new ApprovalNotOpen({ sessionId: session.id, requestId: answer.requestId }),
          ),
        answerQuestion: (session, answer) =>
          answerRequest(
            session,
            answer,
            new QuestionNotOpen({ sessionId: session.id, requestId: answer.requestId }),
          ),
        interrupt: (sessionId, turn) =>
          locked(
            sessionId,
            Effect.gen(function* () {
              const run = runs.get(sessionId)
              // The agent may already run the turn after the one the user saw.
              if (!run || (turn !== undefined && run.turn() !== turn)) return
              // No turn to stop: the tasks run in the agent, so the agent stops.
              if (!run.busy() && run.hasTasks()) return yield* run.stopInterrupted
              const pending = yield* sessions.pendingMessages(sessionId)
              const withdrawn = yield* withdrawAll(sessionId, run, pending)
              if (withdrawn.includes(true)) return
              const prompt = run.droppable()
              // A pending message the agent already took may have started the next turn: ending the run would kill it.
              if (prompt !== null && !withdrawn.includes(false))
                return yield* dropTurn(sessionId, run, prompt)
              yield* interruptTurn(sessionId, run)
            }),
          ),
        stopTask: (sessionId, taskId) =>
          locked(
            sessionId,
            Effect.gen(function* () {
              const run = runs.get(sessionId)
              const task = (yield* sessions.findById(sessionId))?.backgroundTasks.find(
                (candidate) => candidate.taskId === taskId,
              )
              if (!run || !task) return
              yield* run.record({
                type: "task_stop",
                taskId,
                description: task.description,
                raw: null,
              })
              yield* run.stopTask(taskId)
            }),
          ),
        sendNow: (sessionId) =>
          locked(
            sessionId,
            Effect.gen(function* () {
              const run = runs.get(sessionId)
              if (run && (yield* sessions.pendingMessages(sessionId)).length > 0) {
                yield* interruptTurn(sessionId, run)
              }
            }),
          ),
        withdraw: (sessionId, messageId) =>
          locked(
            sessionId,
            Effect.gen(function* () {
              const run = runs.get(sessionId)
              const pending = yield* sessions.pendingMessages(sessionId)
              if (!run || !pending.some((message) => message.id === messageId)) return
              yield* withdraw(sessionId, run, messageId)
            }),
          ),
        stop: (sessionId) => locked(sessionId, stopRun(sessionId)),
        close: (sessionId, effect) =>
          locked(sessionId, stopRun(sessionId).pipe(Effect.andThen(effect))),
        exclusive: (sessionId, effect) => locked(sessionId, effect),
        taskOutput: (sessionId, taskId) =>
          Effect.suspend(() => runs.get(sessionId)?.taskOutput(taskId) ?? Effect.succeed(null)),
        inSendOrder: (sessionId, effect) => sendOrder.withLock(sessionId, effect),
        forkInSendOrder: (sessionId, effect) =>
          Effect.uninterruptibleMask((restore) =>
            Effect.suspend(() => {
              const entry = sendOrder.enter(sessionId)
              const leave = sendOrder.leave(sessionId, entry)
              return restore(entry.lock.take(1)).pipe(
                Effect.onInterrupt(() => leave),
                Effect.andThen(
                  Effect.forkIn(
                    Effect.interruptible(effect).pipe(
                      Effect.ensuring(entry.lock.release(1).pipe(Effect.andThen(leave))),
                    ),
                    layerScope,
                  ),
                ),
                Effect.asVoid,
              )
            }),
          ),
        starting: (sessionId, effect) =>
          Effect.acquireUseRelease(
            addStarting(sessionId, 1),
            () => effect,
            () => addStarting(sessionId, -1),
          ),
        isRunning: (sessionId) =>
          Effect.sync(() => runs.has(sessionId) || startingCount.has(sessionId)),
        // Not under the session's lock, which the answer takes.
        ask: (sessionId, request) =>
          Effect.suspend(() => {
            const run = runs.get(sessionId)
            return run === undefined ? Effect.succeed(null) : run.ask(request)
          }),
        chainDepth: (sessionId) => Effect.sync(() => runs.get(sessionId)?.chainDepth() ?? 0),
        acting: (sessionId) =>
          Effect.sync(() => {
            const run = runs.get(sessionId)
            return run !== undefined && (run.busy() || run.hasTasks())
          }),
        record: (session, event) =>
          locked(
            session.id,
            Effect.suspend(
              () =>
                runs.get(session.id)?.record(event) ??
                openWriter(session).pipe(Effect.flatMap((writer) => writer.record(event))),
            ),
          ),
      }
    }),
  )

export const layerSessionRuns = Layer.unwrap(
  Effect.gen(function* () {
    const settings = yield* CurrentSettings
    return layerSessionRunsWith(
      "10 seconds",
      settings.get.pipe(Effect.map(({ agents }) => Duration.minutes(agents.stopWhenIdleMinutes))),
      settings.get.pipe(Effect.map(({ agents }) => agents.promptSuggestions)),
      settings.get.pipe(Effect.map(({ claude }) => claude.showThinking)),
    )
  }),
)
