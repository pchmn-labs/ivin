import { DateTime, Effect, PubSub, Stream } from "effect"
import {
  CheckoutHasLocalChanges,
  CheckoutRefused,
  GitRefused,
  HarnessNotInstalled,
  SessionAlreadyStarted,
  SessionNotFound,
  SessionRpcs,
  type AgentCommand,
  type Harness,
  type HarnessRunOptions,
  type LocalChangesChoice,
  type RelaunchFailure,
  type RunOptions,
  type Session,
  type SessionChange,
  type SessionStatus,
  type WaitingFor,
} from "@ivin/contracts/session"
import type { AccountUsageNotRead } from "@ivin/contracts/session"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { makeFakeClock, type FakeClock } from "./core.ts"
import { fakeNameOf, fakeRunOptions } from "./run-options.ts"
import { makeSessionMessageHandlers } from "./session-message.ts"

export interface SessionTranscriptBridge {
  readonly itemsOf: (sessionId: string) => Array<TranscriptItem>
  readonly publish: (item: TranscriptItem) => void
  readonly upsert: (item: TranscriptItem) => void
  readonly deleteSession: (sessionId: string) => void
  readonly recordStoredImage: (image: {
    id: string
    sessionId: string
    bytes: number
    sentAt: number
    deleted: boolean
  }) => void
}

export interface SessionWorktreeBridge {
  readonly worktrees: ReadonlyArray<{ readonly path: string; readonly branch: string | null }>
  readonly checkout: {
    branch: string | null
    defaultBranch: string | null
    defaultBranchInWorktree: boolean
    behind: number
    dirty: boolean
    pullRefusal: string | null
  }
  readonly branches: ReadonlyArray<{
    readonly name: string
    readonly remote: boolean
    readonly worktreePath: string | null
  }>
}

export interface FakeSessionOptions {
  readonly clock?: FakeClock
  readonly harness?: Harness
  readonly runOptions?: HarnessRunOptions
  readonly otherHarnesses?: ReadonlyArray<{
    readonly id: Harness
    readonly runOptions: HarnessRunOptions | null
  }>
  readonly transcript?: SessionTranscriptBridge
  readonly worktree?: SessionWorktreeBridge
  readonly onArchive?: (session: Session) => void
  readonly onDelete?: (session: Session) => void
}

const noopTranscript = (): SessionTranscriptBridge => {
  const items = new Map<string, Array<TranscriptItem>>()
  return {
    itemsOf: (sessionId) => {
      const list = items.get(sessionId) ?? []
      items.set(sessionId, list)
      return list
    },
    publish: (item) => {
      const list = items.get(item.sessionId) ?? []
      list.push(item)
      items.set(item.sessionId, list)
    },
    upsert: () => {},
    deleteSession: (sessionId) => void items.delete(sessionId),
    recordStoredImage: () => {},
  }
}

const defaultWorktree = (): SessionWorktreeBridge => ({
  worktrees: [],
  checkout: {
    branch: "main",
    defaultBranch: "main",
    defaultBranchInWorktree: false,
    behind: 0,
    dirty: false,
    pullRefusal: null,
  },
  branches: [],
})

export const fakeSessionSlice = (options: FakeSessionOptions = {}) => {
  const clock = options.clock ?? makeFakeClock()
  const harness = options.harness ?? "claude"
  const runOptions = options.runOptions ?? fakeRunOptions
  const harnesses = [{ id: harness, runOptions }, ...(options.otherHarnesses ?? [])]
  const transcript = options.transcript ?? noopTranscript()
  const worktree = options.worktree ?? defaultWorktree()

  const sessions = new Map<string, Session>()
  const sessionChanges = Effect.runSync(PubSub.unbounded<SessionChange>())
  const taskOutputs = new Map<string, string>()
  const stoppedTasks: string[] = []
  const closedTodoLists: string[] = []
  const markedSeen: string[] = []
  const localChangesChoices: Array<LocalChangesChoice | "stash before pull"> = []
  let agentCommands: ReadonlyArray<AgentCommand> | null = null
  let accountUsage: Effect.Effect<string, AccountUsageNotRead> = Effect.never
  const accountUsageReads: string[] = []
  let worktreeFailure: string | null = null
  let checkoutFailure: string | null = null

  const saveSession = (changed: Session) => {
    const before = sessions.get(changed.id)
    const session =
      before && before.status !== changed.status
        ? {
            ...changed,
            statusChangedAt: clock.tick(),
            unseen:
              (changed.status === "idle" || changed.status === "failed") &&
              (before.unseen ||
                before.status === "working" ||
                before.status === "waiting" ||
                before.status === "in_background"),
          }
        : changed
    sessions.set(session.id, session)
    const change: SessionChange =
      session.archivedAt === null
        ? { _tag: "changed", session }
        : { _tag: "removed", sessionId: session.id, projectPath: session.projectPath }
    Effect.runSync(PubSub.publish(sessionChanges, change))
    return session
  }

  const existing = (sessionId: string) =>
    Effect.suspend(() => {
      const session = sessions.get(sessionId)
      return session ? Effect.succeed(session) : Effect.fail(new SessionNotFound({ sessionId }))
    })

  const readMessages = (session: Session, steer: boolean) => {
    for (const message of session.pendingMessages) {
      transcript.publish({
        ...message,
        sessionId: session.id,
        position: transcript.itemsOf(session.id).length,
        at: 0,
        type: "message",
        role: "user",
        steer,
      })
    }
    saveSession({ ...sessions.get(session.id)!, pendingMessages: [] })
  }

  const messagePart = makeSessionMessageHandlers({
    sessions,
    clock,
    transcript,
    worktrees: worktree.worktrees,
    getWorktreeFailure: () => worktreeFailure,
    saveSession,
  })

  const handlers = SessionRpcs.of({
    ...messagePart.handlers,
    "session.create": ({
      projectPath,
      parentSessionId = null,
    }: {
      projectPath: string
      parentSessionId?: string | null | undefined
    }) =>
      Effect.sync(() => {
        const at = clock.tick()
        const session: Session = {
          id: `session-${clock.nextId()}`,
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
          parentSessionId,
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
          turn: 0,
          turnRunning: false,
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
          const items = transcript.itemsOf(sessionId)
          transcript.publish({
            id: `run-option-${clock.nextId()}`,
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
        options.onArchive?.(session)
        saveSession({ ...session, status: "idle", archivedAt: clock.tick() })
      }),
    "session.restore": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => saveSession({ ...session, archivedAt: null })),
    "session.delete": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => {
        options.onDelete?.(session)
        sessions.delete(sessionId)
        transcript.deleteSession(sessionId)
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
        const items = transcript.itemsOf(sessionId)
        transcript.publish({
          id: `interruption-${clock.nextId()}`,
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
          lastActivityAt: clock.tick(),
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
        transcript.publish({
          id: `interruption-${clock.nextId()}`,
          sessionId,
          position: transcript.itemsOf(sessionId).length,
          at: 0,
          type: "interruption",
        })
        readMessages(session, false)
        return saveSession({
          ...sessions.get(sessionId)!,
          status: "working",
          lastActivityAt: clock.tick(),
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
    "session.closeTodoList": ({
      sessionId,
      toolCallId,
    }: {
      sessionId: string
      toolCallId: string
    }) =>
      Effect.sync(() => {
        closedTodoLists.push(toolCallId)
        const items = transcript.itemsOf(sessionId)
        const index = items.findIndex(
          (item) => item.type === "tool_call" && item.toolCallId === toolCallId,
        )
        const item = items[index]
        if (item?.type !== "tool_call") return
        items[index] = { ...item, todosClosed: true }
        transcript.upsert(items[index])
      }),
    "session.listAgentCommands": ({ sessionId }: { sessionId: string }) =>
      sessions.has(sessionId)
        ? Effect.sync(() => agentCommands)
        : Effect.fail(new SessionNotFound({ sessionId })),
    "session.readAccountUsage": ({ sessionId }: { sessionId: string }) =>
      sessions.has(sessionId)
        ? Effect.suspend(() => {
            accountUsageReads.push(sessionId)
            return accountUsage
          })
        : Effect.fail(new SessionNotFound({ sessionId })),
    // The window never inspects a session: only the CLI does.
    "session.inspect": ({ sessionId }: { sessionId: string }) =>
      Effect.fail(new SessionNotFound({ sessionId })),
    // The window never calls these: only `ivin` and its MCP server do.
    "session.listOthers": ({ sessionId }: { sessionId: string }) =>
      Effect.fail(new SessionNotFound({ sessionId })),
    "session.readMessages": ({ sessionId }: { sessionId: string }) =>
      Effect.fail(new SessionNotFound({ sessionId })),
    "session.createChild": ({ parentSessionId }: { parentSessionId: string }) =>
      Effect.fail(new SessionNotFound({ sessionId: parentSessionId })),
    "session.sendToSession": ({ sessionId }: { sessionId: string }) =>
      Effect.fail(new SessionNotFound({ sessionId })),
    "session.showDrawing": ({ sessionId }: { sessionId: string }) =>
      Effect.fail(new SessionNotFound({ sessionId })),
    "session.taskOutput": ({ sessionId, taskId }: { sessionId: string; taskId: string }) =>
      Effect.sync(() => taskOutputs.get(`${sessionId}/${taskId}`) ?? null),
    "session.switchToDefaultBranch": ({ sessionId, localChanges }) =>
      worktree.checkout.dirty && !localChanges
        ? Effect.fail(new CheckoutHasLocalChanges({ sessionId }))
        : Effect.sync(() => {
            if (localChanges) localChangesChoices.push(localChanges)
            Object.assign(worktree.checkout, {
              branch: worktree.checkout.defaultBranch,
              behind: 0,
              dirty: false,
            })
            return saveSession({ ...sessions.get(sessionId)!, branch: worktree.checkout.branch })
          }),
    "session.fastForward": ({ sessionId, stash }) =>
      worktree.checkout.dirty && worktree.checkout.pullRefusal !== null && stash !== true
        ? Effect.fail(
            new GitRefused({
              sessionId,
              message: worktree.checkout.pullRefusal,
              blockedByLocalChanges: true,
            }),
          )
        : Effect.sync(() => {
            if (stash === true) localChangesChoices.push("stash before pull")
            Object.assign(worktree.checkout, {
              behind: 0,
              dirty: stash === true ? false : worktree.checkout.dirty,
            })
            return sessions.get(sessionId)!
          }),
    "session.pickBranch": (input: { sessionId: string; name: string; remote: boolean }) =>
      Effect.suspend((): Effect.Effect<Session, CheckoutRefused> => {
        if (checkoutFailure !== null) {
          return Effect.fail(
            new CheckoutRefused({ sessionId: input.sessionId, gitMessage: checkoutFailure }),
          )
        }
        const session = sessions.get(input.sessionId)!
        const name = input.remote ? input.name.slice("origin/".length) : input.name
        const holder =
          worktree.branches.find((b) => !b.remote && b.name === name)?.worktreePath ?? null
        const workingFolder = holder ?? session.workingFolder
        return Effect.succeed(
          saveSession({
            ...session,
            workingFolder,
            inWorktree: workingFolder !== session.projectPath,
            branch: name,
          }),
        )
      }),
  })

  return {
    group: SessionRpcs,
    handlers,
    sessions,
    saveSession,
    controls: {
      sessions,
      // What `session.taskOutput` returns for a running command, by `<sessionId>/<taskId>`.
      taskOutputs,
      // `<sessionId>/<taskId>` of each task `session.stopTask` was called for.
      stoppedTasks,
      // The tool call of each to-do list `session.closeTodoList` was called for.
      closedTodoLists,
      markedSeen,
      // What `session.listAgentCommands` returns for every session; null for a harness without them.
      get agentCommands() {
        return agentCommands
      },
      set agentCommands(value: ReadonlyArray<AgentCommand> | null) {
        agentCommands = value
      },
      // What `session.readAccountUsage` answers; it never answers until set.
      set accountUsage(value: Effect.Effect<string, AccountUsageNotRead>) {
        accountUsage = value
      },
      // The session of each `session.readAccountUsage` call.
      accountUsageReads,
      setProviderSessionId: (sessionId: string, providerSessionId: string) => {
        saveSession({ ...sessions.get(sessionId)!, providerSessionId })
      },
      // Changes a session's status as the server would, and streams it to `session.watch`.
      setStatus: (sessionId: string, status: SessionStatus, waitingFor?: WaitingFor) => {
        const session = sessions.get(sessionId)!
        saveSession({
          ...session,
          status,
          waitingFor: status === "waiting" ? (waitingFor ?? session.waitingFor) : null,
        })
      },
      // Archives a session as another client would, and streams it to `session.watch`.
      archiveSession: (sessionId: string) =>
        void saveSession({ ...sessions.get(sessionId)!, archivedAt: clock.tick() }),
      // Marks the first turn after a change of run options as failed, as the server would.
      failRelaunch: (sessionId: string, failure: RelaunchFailure) =>
        void saveSession({ ...sessions.get(sessionId)!, relaunchFailure: failure }),
      // Changes the tasks a session lists, as the server does when a task starts or ends.
      setBackgroundTasks: (sessionId: string, backgroundTasks: Session["backgroundTasks"]) =>
        void saveSession({ ...sessions.get(sessionId)!, backgroundTasks }),
      // Moves a session to another working folder, as the server does when the agent enters a worktree.
      moveSession: (sessionId: string, workingFolder: string) => {
        const session = sessions.get(sessionId)!
        saveSession({
          ...session,
          workingFolder,
          inWorktree: workingFolder !== session.projectPath,
        })
      },
      // The agent takes the session's pending messages into its running turn, as steers.
      readPendingMessages: (sessionId: string) => readMessages(sessions.get(sessionId)!, true),
      ...messagePart.controls,
      localChangesChoices: localChangesChoices as ReadonlyArray<
        LocalChangesChoice | "stash before pull"
      >,
      // Makes every sendMessage fail as git would, storing this message; null sends again.
      failWorktreeWith: (gitMessage: string | null) => void (worktreeFailure = gitMessage),
      // Makes every pickBranch fail as git would, with this message; null picks again.
      failCheckoutWith: (gitMessage: string | null) => void (checkoutFailure = gitMessage),
    },
  }
}
