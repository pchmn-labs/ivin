import type { Session } from "@ivin/contracts/session"
import type { HarnessDelta, HarnessEvent, PluginApproval } from "@ivin/contracts/transcript"
import type { ApprovalDecision, HarnessError, RequestAnswer } from "@ivin/harness"
import { Clock, DateTime, Deferred, Duration, Effect, Fiber, Semaphore } from "effect"
import { PluginBridge, type PluginEvent } from "../../plugin/usecases/plugin-bridge.ts"
import { guarded, logError } from "../../log/usecases/log-error.ts"
import {
  applyEvent,
  stoppedTaskEvents,
  unansweredEvents,
} from "../../transcript/rules/derive-items.ts"
import {
  applyDelta,
  blockAfterEvent,
  finishedEventId,
  type StreamedBlock,
} from "../../transcript/rules/streamed-block.ts"
import { ensureItems } from "../../transcript/usecases/ensure-items.ts"
import { sessionTools } from "../../transcript/usecases/session-tools.ts"
import { ItemFeed } from "../../transcript/usecases/item-feed.ts"
import { TranscriptStore } from "../../transcript/usecases/transcript-store.ts"
import { withToolKind } from "../../transcript/rules/with-tool-kind.ts"
import { shortenEvent, shortenItem } from "../../transcript/rules/shorten-tool-call.ts"
import { SessionFeed } from "./session-feed.ts"
import { setSessionStatus } from "./session-status.ts"
import { SessionStore } from "./session-store.ts"

export type TranscriptWriter = Effect.Success<ReturnType<typeof openTranscriptWriter>>

// Events that change what the session list shows besides its place in the order.
const SESSION_VISIBLE = new Set<HarnessEvent["type"]>([
  "user_message",
  "approval_request",
  "question_request",
  "task_started",
  "task_ended",
])

const ACTIVITY_PUBLISH_EVERY = Duration.seconds(1)

export const openTranscriptWriter = (session: Session) =>
  Effect.gen(function* () {
    const tools = yield* sessionTools(session.id)
    const transcript = yield* TranscriptStore
    const feed = yield* ItemFeed
    const sessionFeed = yield* SessionFeed
    const sessions = yield* SessionStore
    const bridge = yield* PluginBridge
    const context = yield* Effect.context<SessionStore | SessionFeed>()
    const setStatus = (...args: Parameters<typeof setSessionStatus>) =>
      setSessionStatus(...args).pipe(Effect.provideContext(context))

    yield* ensureItems(session.id)
    let sequence = yield* transcript.lastSequence(session.id)
    let itemState = yield* transcript.itemState(session.id)
    let streamed: StreamedBlock | null = null
    const writing = yield* Semaphore.make(1)
    // The approvals plugins asked for, each waiting on the id of the choice picked, or null.
    const asked = new Map<
      string,
      { readonly request: PluginApproval; readonly answer: Deferred.Deferred<string | null> }
    >()
    const settleAsked = (requestId: string, choice: string | null) =>
      Effect.suspend(() => {
        const open = asked.get(requestId)
        if (open === undefined) return Effect.void
        asked.delete(requestId)
        return Deferred.succeed(open.answer, choice)
      })

    // Publishes at most once per window for events that only move `last_activity_at`; the last one is never dropped.
    let publishedAt = Number.NEGATIVE_INFINITY
    let trailing = false
    let trailingFiber: Fiber.Fiber<void> | null = null
    const publishNow = Effect.gen(function* () {
      publishedAt = yield* Clock.currentTimeMillis
      yield* sessionFeed.publish(session.id)
    })
    const publishActivity = Effect.gen(function* () {
      if (trailing) return
      const wait =
        publishedAt + Duration.toMillis(ACTIVITY_PUBLISH_EVERY) - (yield* Clock.currentTimeMillis)
      if (wait <= 0) return yield* publishNow
      trailing = true
      trailingFiber = yield* Effect.sleep(wait).pipe(
        Effect.andThen(Effect.suspend(() => ((trailing = false), publishNow))),
        Effect.forkDetach,
      )
    })
    // Ends the run's pending publish, sent now so the last activity is not dropped.
    const closeActivity = Effect.suspend(() => {
      const fiber = trailingFiber
      trailingFiber = null
      if (!trailing || fiber === null) return Effect.void
      trailing = false
      return Fiber.interrupt(fiber).pipe(Effect.andThen(publishNow))
    })

    const write = (event: HarnessEvent, id?: string, { touch = true } = {}) =>
      Effect.gen(function* () {
        const at = yield* DateTime.now
        sequence += 1
        // A subagent's step is no part of the text the agent is streaming.
        const stepOfTask = "parentToolCallId" in event && event.parentToolCallId !== undefined
        const reserved =
          !stepOfTask && (event.type === "assistant_text" || event.type === "thinking")
            ? finishedEventId(streamed, event.type)
            : undefined
        if (!stepOfTask) streamed = blockAfterEvent(streamed, event)
        const { raw: _raw, ...body } = event
        const stored = {
          ...body,
          id: id ?? reserved ?? crypto.randomUUID(),
          sessionId: session.id,
          sequence,
          at,
        }
        const next = applyEvent(itemState, stored, tools)
        yield* transcript.append(
          stored,
          {
            items: [next.item, next.list ?? null].filter((item) => item !== null),
            openMessageId: next.state.openMessage?.id ?? null,
          },
          touch ? at : null,
        )
        itemState = next.state
        if (next.list) yield* feed.publish({ type: "upsert", item: shortenItem(next.list) })
        if (next.item) yield* feed.publish({ type: "upsert", item: shortenItem(next.item) })
        else if (event.type === "context")
          yield* feed.publish({ type: "context", sessionId: session.id })
        if (SESSION_VISIBLE.has(event.type)) yield* publishNow
        else if (touch) yield* publishActivity
        yield* bridge.publish(
          "transcript.event",
          sessions.findById(session.id).pipe(
            Effect.map((current): PluginEvent => ({
              kind: "transcript.event",
              session: current ?? session,
              event: withToolKind(shortenEvent(stored), tools.toolKind),
            })),
          ),
        )
      })

    const syncTasks = Effect.suspend(() =>
      sessions
        .setBackgroundTasks(
          session.id,
          [...itemState.openTasks.values()].map(
            ({ id, taskId, toolCallId, kind, description, at }) => ({
              taskId,
              kind,
              description,
              itemId: id,
              toolCallId,
              at,
            }),
          ),
        )
        .pipe(Effect.andThen(sessionFeed.publish(session.id))),
    )

    const record = (event: HarnessEvent, id?: string) =>
      writing.withPermits(1)(
        write(event, id).pipe(
          Effect.andThen(
            event.type === "approval_request"
              ? setStatus(session.id, "waiting", "approval")
              : event.type === "question_request"
                ? setStatus(session.id, "waiting", "question")
                : event.type === "task_started" || event.type === "task_ended"
                  ? syncTasks
                  : Effect.void,
          ),
        ),
      )

    // Waits until the user picks one of the request's choices; null when `isOpen` is false as it is recorded, or when the turn ends first.
    // Interrupted, it leaves the request unanswered.
    const ask = (request: PluginApproval, isOpen: () => boolean, turnOpen: () => boolean) =>
      Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          const requestId = `plugin-${crypto.randomUUID()}`
          const answer = yield* Deferred.make<string | null>()
          // Under the permit, so a turn that ends meanwhile either sees the request or is seen by it.
          const recorded = yield* writing.withPermits(1)(
            Effect.gen(function* () {
              if (!isOpen()) return false
              asked.set(requestId, { request, answer })
              yield* write({
                type: "approval_request",
                requestId,
                toolCallId: null,
                name: request.title,
                input: request.detail ?? "",
                asked: request,
                raw: null,
              })
              yield* setStatus(session.id, "waiting", "approval")
              return true
            }),
          )
          if (!recorded) return null
          return yield* restore(Deferred.await(answer)).pipe(
            Effect.onInterrupt(() => leaveUnanswered(requestId, turnOpen())),
          )
        }),
      )

    // The choice decides allow or deny; an answer that names none takes the first choice of its side.
    const pluginDecision = (request: PluginApproval, answer: ApprovalDecision) => {
      const named = request.choices.find(({ id }) => id === answer.choice)
      const picked = named ?? request.choices.find(({ deny }) => (deny ?? false) !== answer.allow)
      return picked === undefined ? null : { choice: picked.id, allow: picked.deny !== true }
    }

    const statusAfterAnswers = (turnOpen: boolean) => {
      const stillOpen = [...itemState.openRequests.values()].at(-1)
      if (stillOpen !== undefined) return setStatus(session.id, "waiting", stillOpen.type)
      if (turnOpen) return setStatus(session.id, "working")
      return setStatus(session.id, itemState.openTasks.size > 0 ? "in_background" : "idle")
    }

    const leaveUnanswered = (requestId: string, turnOpen: boolean) =>
      writing.withPermits(1)(
        Effect.suspend(() =>
          !asked.has(requestId) || !itemState.openRequests.has(requestId)
            ? Effect.void
            : write({ type: "request_unanswered", requestId, raw: null }, undefined, {
                touch: false,
              }).pipe(
                Effect.andThen(Effect.suspend(() => statusAfterAnswers(turnOpen))),
                Effect.andThen(settleAsked(requestId, null)),
              ),
        ),
      )

    // Check, decision and status share one permit so a turn-ending idle cannot land between them.
    // Null when no request of the answer's kind is open, or the answer fits none of a plugin's choices; "plugin" when a plugin asked for it.
    const decide = (answer: RequestAnswer, turnOpen = true) =>
      writing.withPermits(1)(
        Effect.gen(function* () {
          const { requestId } = answer
          const kind = "allow" in answer ? "approval" : "question"
          if (itemState.openRequests.get(requestId)?.type !== kind) return null
          const plugin = asked.get(requestId)
          if (plugin !== undefined && "allow" in answer) {
            const decision = pluginDecision(plugin.request, answer)
            if (decision === null) return null
            yield* write({ type: "approval_decision", requestId, ...decision, raw: null })
            yield* statusAfterAnswers(turnOpen)
            yield* settleAsked(requestId, decision.choice)
            return "plugin" as const
          }
          yield* write(
            "allow" in answer
              ? { type: "approval_decision", requestId, allow: answer.allow, raw: null }
              : { type: "question_answer", requestId, answers: answer.answers, raw: null },
          )
          yield* statusAfterAnswers(true)
          return "agent" as const
        }),
      )

    // Not the user's activity, so the session keeps its place in the sidebar.
    const writeUnanswered = Effect.suspend(() =>
      Effect.forEach(
        unansweredEvents(itemState),
        (event) =>
          write(event, undefined, { touch: false }).pipe(
            Effect.andThen(
              event.type === "request_unanswered"
                ? settleAsked(event.requestId, null)
                : Effect.void,
            ),
          ),
        { discard: true },
      ),
    )

    // A run that ends takes its tasks with it.
    const writeStoppedTasks = Effect.suspend(() =>
      itemState.openTasks.size === 0
        ? Effect.void
        : Effect.forEach(
            stoppedTaskEvents(itemState),
            (event) => write(event, undefined, { touch: false }),
            { discard: true },
          ).pipe(Effect.andThen(syncTasks)),
    )

    const closeRequests = writing.withPermits(1)(
      writeUnanswered.pipe(Effect.andThen(writeStoppedTasks)),
    )

    // A turn that ends leaves the session in background while a task still runs.
    const afterTurn = Effect.suspend(() =>
      setStatus(session.id, itemState.openTasks.size > 0 ? "in_background" : "idle"),
    )

    const turnStatus = (status: "running" | "idle") =>
      writing.withPermits(1)(
        Effect.suspend(() =>
          status === "running" && itemState.openRequests.size > 0
            ? Effect.void
            : status === "idle"
              ? writeUnanswered.pipe(Effect.andThen(afterTurn))
              : setStatus(session.id, "working"),
        ),
      )

    // The last task ending with no turn running leaves nothing to show: the session is idle, and a plugin's approval goes unanswered.
    const afterTaskEnded = (turnOpen: boolean) =>
      writing.withPermits(1)(
        Effect.suspend(() =>
          turnOpen || itemState.openTasks.size > 0
            ? Effect.void
            : Effect.forEach(
                [...asked.keys()].filter((requestId) => itemState.openRequests.has(requestId)),
                (requestId) =>
                  write({ type: "request_unanswered", requestId, raw: null }, undefined, {
                    touch: false,
                  }).pipe(Effect.andThen(settleAsked(requestId, null))),
                { discard: true },
              ).pipe(Effect.andThen(setStatus(session.id, "idle"))),
        ),
      )

    const afterTaskStarted = (turnOpen: boolean) =>
      writing.withPermits(1)(
        Effect.suspend(() =>
          turnOpen || itemState.openRequests.size > 0
            ? Effect.void
            : setStatus(session.id, "in_background"),
        ),
      )

    const openTask = (taskId: string) => itemState.openTasks.get(taskId)
    const hasOpenTasks = () => itemState.openTasks.size > 0

    const stream = (delta: HarnessDelta) =>
      writing.withPermits(1)(
        Effect.suspend(() => {
          const next = applyDelta(streamed, itemState, sequence, delta, () => crypto.randomUUID())
          streamed = next.block
          return feed.publish({ type: "delta", sessionId: session.id, ...next.change })
        }),
      )

    const fail = (error: HarnessError) =>
      logError("harness run", error).pipe(
        Effect.andThen(
          guarded("record run error", record({ type: "error", message: error.message, raw: null })),
        ),
        Effect.andThen(guarded("set failed status", setStatus(session.id, "failed"))),
      )

    const hasOpenRequests = () => itemState.openRequests.size > 0

    return {
      record,
      stream,
      ask,
      decide,
      turnStatus,
      afterTaskStarted,
      afterTaskEnded,
      openTask,
      hasOpenTasks,
      closeRequests,
      closeActivity,
      hasOpenRequests,
      fail,
    }
  })

// For the sessions whose agent was running when the server last stopped.
export const closeRequestsLeftOpen = (sessionIds: readonly string[]) =>
  Effect.forEach(
    sessionIds,
    (sessionId) =>
      guarded(
        "close requests left open",
        Effect.gen(function* () {
          const session = yield* (yield* SessionStore).findById(sessionId)
          if (session) yield* (yield* openTranscriptWriter(session)).closeRequests
        }),
      ),
    { discard: true },
  )
