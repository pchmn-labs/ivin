import { DateTime, Effect, PubSub, Stream } from "effect"
import {
  SessionNotFound,
  HarnessNotInstalled,
  SessionAlreadyStarted,
  type Harness,
  type RunOptions,
  type Session,
  type SessionChange,
} from "@ivin/contracts/session"
import { fakeNameOf } from "./run-options.ts"
import type { FakeState, RpcHandlers } from "./state.ts"
import type { FakeServer } from "./types.ts"

export const makeSession = (state: FakeState) => {
  const {
    harness,
    runOptions,
    harnesses,
    sessions,
    transcripts,
    sessionChanges,
    annotationsOf,
    removeAnnotation,
    tick,
    itemsOf,
    publish,
    saveSession,
    existing,
    removeTab,
  } = state
  const taskOutputs = new Map<string, string>()
  const stoppedTasks: string[] = []
  const markedSeen: string[] = []
  const readMessages = (session: Session, steer: boolean) => {
    for (const message of session.pendingMessages) {
      publish({
        ...message,
        sessionId: session.id,
        position: itemsOf(session.id).length,
        at: 0,
        type: "message",
        role: "user",
        steer,
      })
    }
    saveSession({ ...sessions.get(session.id)!, pendingMessages: [] })
  }
  const handlers = {
    "session.create": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() => {
        const at = tick()
        const session: Session = {
          id: `session-${state.nextId++}`,
          projectPath,
          workingFolder: projectPath,
          inWorktree: false,
          branch: "main",
          started: false,
          workingFolderDeleted: false,
          harness,
          providerSessionId: null,
          model: runOptions.model.default,
          effort: runOptions.effort.default,
          permissionMode: runOptions.permissionMode.default,
          relaunchFailure: null,
          firstMessageFailure: null,
          pendingMessages: [],
          unreadMessages: [],
          promptSuggestion: null,
          backgroundTasks: [],
          title: "New session",
          status: "idle",
          statusChangedAt: at,
          unseen: false,
          createdAt: at,
          lastActivityAt: at,
          archivedAt: null,
          lastImageNumber: 0,
          waitingFor: null,
        }
        sessions.set(session.id, session)
        return session
      }),
    "session.setRunOptions": ({
      sessionId,
      options: requested,
    }: {
      sessionId: string
      options: Partial<RunOptions>
    }) =>
      Effect.suspend(() => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        for (const option of ["model", "effort", "permissionMode"] as const) {
          const to = requested[option]
          if (to === undefined || to === session[option] || !session.started) continue
          const items = itemsOf(sessionId)
          publish({
            id: `run-option-${state.nextId++}`,
            sessionId,
            position: (items.at(-1)?.position ?? -1) + 1,
            at: 0,
            type: "run_option",
            option,
            from: session[option],
            to,
            fromName: fakeNameOf(option, session[option]),
            toName: fakeNameOf(option, to),
          })
        }
        return Effect.succeed(saveSession({ ...session, ...requested, relaunchFailure: null }))
      }),
    "session.setHarness": ({ sessionId, harness: to }: { sessionId: string; harness: Harness }) =>
      Effect.suspend(
        (): Effect.Effect<
          Session,
          SessionNotFound | SessionAlreadyStarted | HarnessNotInstalled
        > => {
          const session = sessions.get(sessionId)
          if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
          if (session.started) return Effect.fail(new SessionAlreadyStarted({ sessionId }))
          const offered = harnesses.find(({ id }) => id === to)?.runOptions ?? null
          if (offered === null) {
            return Effect.fail(new HarnessNotInstalled({ sessionId, harness: to, program: to }))
          }
          return Effect.succeed(
            saveSession({
              ...session,
              harness: to,
              model: offered.model.default,
              effort: offered.effort.default,
              permissionMode: offered.permissionMode.default,
            }),
          )
        },
      ),
    "session.watch": ({ projectPath }: { projectPath: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(sessionChanges), (subscription) =>
          Stream.fromIterable(
            [...sessions.values()]
              .filter((session) => session.archivedAt === null)
              .map((session): SessionChange => ({ _tag: "changed", session })),
          ).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
            Stream.filter(
              (change) =>
                (change._tag === "changed" ? change.session.projectPath : change.projectPath) ===
                projectPath,
            ),
          ),
        ),
      ),
    "session.listArchived": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() =>
        [...sessions.values()]
          .filter((session) => session.projectPath === projectPath && session.archivedAt !== null)
          .toSorted(
            (a, b) => DateTime.toEpochMillis(b.archivedAt!) - DateTime.toEpochMillis(a.archivedAt!),
          ),
      ),
    "session.archive": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => {
        removeTab(session)
        saveSession({ ...session, status: "idle", archivedAt: tick() })
      }),
    "session.restore": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => saveSession({ ...session, archivedAt: null })),
    "session.delete": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => {
        removeTab(session)
        sessions.delete(sessionId)
        transcripts.delete(sessionId)
        annotationsOf({ _tag: "session", sessionId }).forEach(removeAnnotation)
        Effect.runSync(
          PubSub.publish(sessionChanges, {
            _tag: "removed",
            sessionId,
            projectPath: session.projectPath,
          }),
        )
      }),
    "session.interrupt": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => {
        const waiting = sessions.get(sessionId)!
        if (waiting.pendingMessages.length > 0)
          return saveSession({
            ...waiting,
            pendingMessages: [],
            unreadMessages: [...waiting.unreadMessages, ...waiting.pendingMessages],
          })
        const items = itemsOf(sessionId)
        publish({
          id: `interruption-${state.nextId++}`,
          sessionId,
          position: items.length,
          at: 0,
          type: "interruption",
        })
        const session = sessions.get(sessionId)!
        return saveSession({
          ...session,
          status: "idle",
          backgroundTasks: [],
          pendingMessages: [],
          unreadMessages: [...session.unreadMessages, ...session.pendingMessages],
          lastActivityAt: tick(),
        })
      }),
    "session.withdrawMessage": ({
      sessionId,
      messageId,
    }: {
      sessionId: string
      messageId: string
    }) =>
      Effect.sync(() => {
        const session = sessions.get(sessionId)!
        const message = session.pendingMessages.find((pending) => pending.id === messageId)
        if (message === undefined) return session
        return saveSession({
          ...session,
          pendingMessages: session.pendingMessages.filter((pending) => pending !== message),
          unreadMessages: [...session.unreadMessages, message],
        })
      }),
    "session.sendNow": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => {
        const session = sessions.get(sessionId)!
        if (session.pendingMessages.length === 0) return session
        publish({
          id: `interruption-${state.nextId++}`,
          sessionId,
          position: itemsOf(sessionId).length,
          at: 0,
          type: "interruption",
        })
        readMessages(session, false)
        return saveSession({
          ...sessions.get(sessionId)!,
          status: "working",
          lastActivityAt: tick(),
        })
      }),
    "session.list": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() => [...sessions.values()].filter((s) => s.projectPath === projectPath)),
    "session.markSeen": ({ sessionId, statusChangedAt }) =>
      Effect.sync(() => {
        markedSeen.push(sessionId)
        const session = sessions.get(sessionId)
        if (
          session?.unseen &&
          session.statusChangedAt.epochMilliseconds === statusChangedAt.epochMilliseconds
        ) {
          saveSession({ ...session, unseen: false })
        }
      }),
    "session.rename": ({ sessionId, title }: { sessionId: string; title: string }) =>
      Effect.sync(() => {
        const renamed = { ...sessions.get(sessionId)!, title }
        sessions.set(sessionId, renamed)
        return renamed
      }),
    "session.stopTask": ({ sessionId, taskId }: { sessionId: string; taskId: string }) =>
      Effect.sync(() => void stoppedTasks.push(`${sessionId}/${taskId}`)),
    "session.listAgentCommands": ({ sessionId }: { sessionId: string }) =>
      sessions.has(sessionId)
        ? Effect.sync(() => state.fake.agentCommands)
        : Effect.fail(new SessionNotFound({ sessionId })),
    "session.taskOutput": ({ sessionId, taskId }: { sessionId: string; taskId: string }) =>
      Effect.sync(() => taskOutputs.get(`${sessionId}/${taskId}`) ?? null),
  } satisfies Partial<RpcHandlers>
  return {
    handlers,
    controls: {
      sessions,
      taskOutputs,
      stoppedTasks,
      markedSeen,
      agentCommands: null as FakeServer["agentCommands"],
      setProviderSessionId: (sessionId, providerSessionId) => {
        saveSession({ ...sessions.get(sessionId)!, providerSessionId })
      },
      setStatus: (sessionId, status, waitingFor) => {
        const session = sessions.get(sessionId)!
        saveSession({
          ...session,
          status,
          waitingFor: status === "waiting" ? (waitingFor ?? session.waitingFor) : null,
        })
      },
      failRelaunch: (sessionId, failure) =>
        void saveSession({ ...sessions.get(sessionId)!, relaunchFailure: failure }),
      setBackgroundTasks: (sessionId, backgroundTasks) =>
        void saveSession({ ...sessions.get(sessionId)!, backgroundTasks }),
      moveSession: (sessionId, workingFolder) => {
        const session = sessions.get(sessionId)!
        saveSession({
          ...session,
          workingFolder,
          inWorktree: workingFolder !== session.projectPath,
        })
      },
      readPendingMessages: (sessionId) => readMessages(sessions.get(sessionId)!, true),
    } satisfies Partial<FakeServer>,
  }
}
