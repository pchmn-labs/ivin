import { Effect } from "effect"
import {
  SessionNotFound,
  WorktreeNotCreated,
  type Session,
  type WorkingFolderChoice,
} from "@ivin/contracts/session"
import type { ImageData, QuestionAnswer } from "@ivin/contracts/transcript"
import type { FakeClock } from "./core.ts"
import type { SessionTranscriptBridge } from "./session.ts"

export interface SentMessage {
  readonly text: string
  readonly images?: ReadonlyArray<ImageData> | undefined
  readonly workingFolder?: WorkingFolderChoice | undefined
  readonly tellParent?: boolean | undefined
}

interface SessionMessageContext {
  readonly sessions: Map<string, Session>
  readonly clock: FakeClock
  readonly transcript: SessionTranscriptBridge
  readonly worktrees: ReadonlyArray<{ readonly path: string; readonly branch: string | null }>
  readonly getWorktreeFailure: () => string | null
  readonly saveSession: (session: Session) => Session
}

export const makeSessionMessageHandlers = ({
  sessions,
  clock,
  transcript,
  worktrees,
  getWorktreeFailure,
  saveSession,
}: SessionMessageContext) => {
  let hold: { readonly wait: Promise<boolean> } | null = null
  const sentMessages: Array<SentMessage> = []
  const pickedFolders: Array<WorkingFolderChoice> = []
  const handlers = {
    "session.sendMessage": (input: {
      readonly sessionId: string
      readonly messageId: string
      readonly text: string
      readonly images?: ReadonlyArray<ImageData> | undefined
      readonly workingFolder?: WorkingFolderChoice | undefined
      readonly tellParent?: boolean | undefined
    }) =>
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
        (session): Effect.Effect<Session, SessionNotFound | WorktreeNotCreated> => {
          if (session === undefined) {
            return Effect.fail(new SessionNotFound({ sessionId: input.sessionId }))
          }
          const failure = getWorktreeFailure()
          if (failure !== null) {
            return Effect.sync(() =>
              transcript.publish({
                id: `error-${clock.nextId()}`,
                sessionId: input.sessionId,
                position: transcript.itemsOf(input.sessionId).length,
                at: 0,
                type: "error",
                message: failure,
              }),
            ).pipe(
              Effect.andThen(
                Effect.fail(new WorktreeNotCreated({ sessionId: input.sessionId, reason: "git" })),
              ),
            )
          }
          return Effect.succeed(session)
        },
      ).pipe(
        Effect.map((session) => {
          const items = transcript.itemsOf(input.sessionId)
          const isFirstMessage = !session.started
          const sent = input.images ?? []
          for (const image of sent) {
            transcript.recordStoredImage({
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
          transcript.publish({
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
            lastActivityAt: clock.tick(),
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
        const items = transcript.itemsOf(input.sessionId)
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
          transcript.upsert(answered)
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
        const items = transcript.itemsOf(input.sessionId)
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
          transcript.upsert(answered)
        }
        const updated = { ...sessions.get(input.sessionId)!, status: "working" as const }
        sessions.set(input.sessionId, updated)
        return updated
      }),
  }
  return {
    handlers,
    controls: {
      sentMessages: sentMessages as ReadonlyArray<SentMessage>,
      pickedFolders: pickedFolders as ReadonlyArray<WorkingFolderChoice>,
      // Makes the next sendMessage wait until `release` is called, or fail.
      holdNextSend: () => {
        let settle!: (ok: boolean) => void
        hold = { wait: new Promise<boolean>((resolve) => (settle = resolve)) }
        return { release: () => settle(true), fail: () => settle(false) }
      },
    },
  }
}
