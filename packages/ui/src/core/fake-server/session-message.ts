import { Effect, PubSub } from "effect"
import {
  SessionNotFound,
  WorktreeNotCreated,
  type Session,
  type WorkingFolderChoice,
} from "@ivin/contracts/session"
import type { QuestionAnswer } from "@ivin/contracts/transcript"
import type { FakeState, RpcHandlers } from "./state.ts"
import type { FakeServer } from "./types.ts"

export const makeSessionMessage = (state: FakeState) => {
  const { sessions, storedImages, worktrees, pubsub, itemsOf, publish, saveSession, tick } = state
  let hold: { readonly wait: Promise<boolean> } | null = null
  const sentMessages: Array<FakeServer["sentMessages"][number]> = []
  const pickedFolders: Array<WorkingFolderChoice> = []
  const handlers = {
    "session.sendMessage": (input) =>
      Effect.flatMap(
        Effect.promise(async () => {
          sentMessages.push(input)
          const held = hold
          hold = null
          if (held) {
            const ok = await held.wait
            if (!ok) throw new Error("send failed")
          }
          return sessions.get(input.sessionId)
        }),
        (session): Effect.Effect<Session, SessionNotFound | WorktreeNotCreated> =>
          session === undefined
            ? Effect.fail(new SessionNotFound({ sessionId: input.sessionId }))
            : state.worktreeFailure !== null
              ? Effect.sync(() =>
                  publish({
                    id: `error-${state.nextId++}`,
                    sessionId: input.sessionId,
                    position: itemsOf(input.sessionId).length,
                    at: 0,
                    type: "error",
                    message: state.worktreeFailure!,
                  }),
                ).pipe(
                  Effect.andThen(
                    Effect.fail(
                      new WorktreeNotCreated({ sessionId: input.sessionId, reason: "git" }),
                    ),
                  ),
                )
              : Effect.succeed(session),
      ).pipe(
        Effect.map((session) => {
          const items = itemsOf(input.sessionId)
          const isFirstMessage = !session.started
          const sent = input.images ?? []
          for (const image of sent) {
            storedImages.set(image.id, {
              id: image.id,
              sessionId: input.sessionId,
              bytes: Math.floor((image.base64.length * 3) / 4),
              sentAt: Date.now(),
              deleted: false,
            })
          }
          const unsent = {
            id: input.messageId,
            text: input.text,
            images: sent.map(({ id, number, mediaType }) => ({ id, number, mediaType })),
          }
          if (session.status === "working" || session.status === "waiting") {
            return saveSession({
              ...session,
              pendingMessages: [...session.pendingMessages, unsent],
              unreadMessages: [],
              promptSuggestion: null,
              backgroundTasks: [],
            })
          }
          publish({
            id: input.messageId,
            sessionId: input.sessionId,
            position: items.length,
            at: 0,
            type: "message",
            role: "user",
            text: input.text,
            images: sent.map(({ id, number, mediaType }) => ({ id, number, mediaType })),
            steer: false,
          })
          const choice = isFirstMessage ? input.workingFolder : undefined
          const worktree =
            choice?.kind === "new_worktree"
              ? {
                  path: `${session.projectPath}/.worktrees/ivin-generated`,
                  branch: "ivin/generated",
                }
              : choice?.kind === "existing_worktree"
                ? worktrees.find((w) => w.path === choice.path)
                : undefined
          const updated: Session = {
            ...session,
            ...(worktree && {
              workingFolder: worktree.path,
              inWorktree: true,
              branch: worktree.branch,
            }),
            started: true,
            workingFolderDeleted: false,
            relaunchFailure: null,
            firstMessageFailure: null,
            unreadMessages: [],
            promptSuggestion: null,
            backgroundTasks: [],
            status: "working",
            title: isFirstMessage ? input.text : session.title,
            lastActivityAt: tick(),
            archivedAt: null,
            lastImageNumber: Math.max(session.lastImageNumber, ...sent.map((i) => i.number)),
            waitingFor: null,
          }
          return saveSession(updated)
        }),
      ),
    "session.pickWorkingFolder": (input: {
      sessionId: string
      workingFolder: WorkingFolderChoice
    }) =>
      Effect.suspend(() => {
        const session = sessions.get(input.sessionId)
        if (session === undefined) {
          return Effect.fail(new SessionNotFound({ sessionId: input.sessionId }))
        }
        pickedFolders.push(input.workingFolder)
        const choice = input.workingFolder
        const folder =
          choice.kind === "checkout"
            ? { path: session.projectPath, inWorktree: false, branch: "main" }
            : choice.kind === "new_worktree"
              ? {
                  path: `${session.projectPath}/.worktrees/ivin-generated`,
                  inWorktree: true,
                  branch: "ivin/generated",
                }
              : {
                  path: choice.path,
                  inWorktree: true,
                  branch: worktrees.find((w) => w.path === choice.path)?.branch ?? null,
                }
        return Effect.succeed(
          saveSession({
            ...session,
            workingFolder: folder.path,
            inWorktree: folder.inWorktree,
            branch: folder.branch,
            workingFolderDeleted: false,
          }),
        )
      }),
    "session.answerApproval": (input: {
      sessionId: string
      requestId: string
      allow: boolean
      choice?: string | undefined
    }) =>
      Effect.sync(() => {
        const items = itemsOf(input.sessionId)
        const index = items.findIndex(
          (i) => i.type === "approval" && i.requestId === input.requestId,
        )
        const item = items[index]
        if (item?.type === "approval") {
          const answered = {
            ...item,
            decision: input.allow ? ("allow" as const) : ("deny" as const),
            ...(input.choice === undefined ? {} : { choice: input.choice }),
          }
          items[index] = answered
          Effect.runSync(PubSub.publish(pubsub, { type: "upsert", item: answered }))
        }
        const updated = { ...sessions.get(input.sessionId)!, status: "working" as const }
        sessions.set(input.sessionId, updated)
        return updated
      }),
    "session.answerQuestion": (input: {
      sessionId: string
      requestId: string
      answers: ReadonlyArray<QuestionAnswer> | null
    }) =>
      Effect.sync(() => {
        const items = itemsOf(input.sessionId)
        const index = items.findIndex(
          (i) => i.type === "question" && i.requestId === input.requestId,
        )
        const item = items[index]
        if (item?.type === "question") {
          const answered =
            input.answers === null
              ? { ...item, status: "declined" as const }
              : { ...item, status: "answered" as const, answers: input.answers }
          items[index] = answered
          Effect.runSync(PubSub.publish(pubsub, { type: "upsert", item: answered }))
        }
        const updated = { ...sessions.get(input.sessionId)!, status: "working" as const }
        sessions.set(input.sessionId, updated)
        return updated
      }),
  } satisfies Partial<RpcHandlers>
  return {
    handlers,
    controls: {
      sentMessages,
      pickedFolders,
      holdNextSend: () => {
        let settle!: (ok: boolean) => void
        hold = { wait: new Promise<boolean>((resolve) => (settle = resolve)) }
        return { release: () => settle(true), fail: () => settle(false) }
      },
    },
  }
}
