import type { ImageData, MessageSender } from "@ivin/contracts/transcript"
import {
  SendMessageError,
  type Session,
  awaitsFirstAgent,
  SessionNotFound,
  type WorkingFolderChoice,
  WorkingFolderDeleted,
} from "@ivin/contracts/session"
import { Cause, Clock, Effect, Option, Schema } from "effect"
import { logFailure } from "../../log/usecases/log-error.ts"
import { ImageStore } from "../../transcript/usecases/image-store.ts"
import { Git } from "../../worktree/usecases/git.ts"
import { titleFromMessage } from "../rules/session-title.ts"
import { awaitsWorkspaceFolder } from "../rules/workspace-start.ts"
import { checkWorkingFolder } from "./check-working-folder.ts"
import { FirstMessageReading } from "./first-message-reading.ts"
import {
  moveToCheckout,
  moveToExistingWorktree,
  moveToNewWorktree,
  moveToWorkspaceStart,
} from "./move-working-folder.ts"
import { installedProvider } from "./session-harness.ts"
import { SessionRuns } from "./session-runs.ts"
import { setSessionStatus } from "./session-status.ts"
import { SessionStore } from "./session-store.ts"

// Empty for a message the user typed.
export interface SentBy {
  readonly sender?: MessageSender
  readonly chainDepth?: number
  readonly opensChild?: boolean
}

export const sendMessage = (
  sessionId: string,
  messageId: string,
  text: string,
  images: readonly ImageData[],
  workingFolder?: WorkingFolderChoice,
  sentBy: SentBy = {},
  tellParent = false,
) =>
  Effect.flatMap(SessionRuns, (runs) =>
    // The worktree made below is kept by the cleanup until the agent's run is registered.
    runs.starting(
      sessionId,
      runs.inSendOrder(
        sessionId,
        send(sessionId, messageId, text, images, workingFolder, sentBy, tellParent),
      ),
    ),
  )

// No caller waits for it, so its place is taken before `create` returns and its failure is kept on the session.
export const forkFirstMessage = (
  sessionId: string,
  text: string,
  workingFolder?: WorkingFolderChoice,
  sentBy: SentBy = {},
) =>
  Effect.flatMap(SessionRuns, (runs) =>
    runs.forkInSendOrder(
      sessionId,
      runs
        .starting(sessionId, send(sessionId, crypto.randomUUID(), text, [], workingFolder, sentBy))
        .pipe(
          Effect.asVoid,
          Effect.catchCause((cause) =>
            Cause.hasInterruptsOnly(cause)
              ? Effect.void
              : keepFirstMessageFailure(sessionId, text, cause),
          ),
        ),
    ),
  )

const encodeSendMessageError = Schema.encodeSync(SendMessageError)

const keepFirstMessageFailure = (sessionId: string, message: string, cause: Cause.Cause<unknown>) =>
  Effect.gen(function* () {
    yield* logFailure("a plugin's or mini-app's first message", cause)
    const store = yield* SessionStore
    const session = yield* store.findById(sessionId)
    // Once stored, the message failed in its run, which already marked the session failed.
    if (session === null || session.started || session.archivedAt !== null) return
    const error = Cause.findErrorOption(cause).pipe(
      Option.filter(Schema.is(SendMessageError)),
      Option.map(encodeSendMessageError),
      Option.getOrNull,
    )
    yield* store.setFirstMessageFailure(sessionId, { message, error })
    yield* setSessionStatus(sessionId, "failed")
  }).pipe(Effect.catchCause((failure) => logFailure("keep the first message failure", failure)))

const parentToTell = (child: Session) =>
  Effect.gen(function* () {
    const { parentSessionId } = child
    if (parentSessionId === null || !awaitsFirstAgent(child)) return undefined
    const parent = yield* (yield* SessionStore).findById(parentSessionId)
    // An archived or deleted parent takes no message, so the agent is not asked to send it one.
    if (parent === null || parent.archivedAt !== null) return undefined
    return { sessionId: parent.id, title: parent.title }
  })

const send = (
  sessionId: string,
  messageId: string,
  text: string,
  images: readonly ImageData[],
  workingFolder: WorkingFolderChoice | undefined,
  sentBy: SentBy,
  tellParent = false,
) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const runs = yield* SessionRuns
    const git = yield* Git
    const found = yield* store.findById(sessionId)
    if (!found) return yield* new SessionNotFound({ sessionId })
    yield* installedProvider(found)
    if ((yield* checkWorkingFolder(found)).workingFolderDeleted) {
      return yield* new WorkingFolderDeleted({ sessionId })
    }
    if (found.relaunchFailure !== null) yield* store.setRelaunchFailure(sessionId, null)
    if (found.unreadMessages.length > 0) yield* store.clearUnreadMessages(sessionId)
    if (!found.started) {
      if (workingFolder?.kind === "new_worktree") {
        yield* moveToNewWorktree(found, "creation", workingFolder)
      } else if (workingFolder?.kind === "existing_worktree") {
        yield* moveToExistingWorktree(found, workingFolder.path, "choice")
      } else if (workingFolder?.kind === "checkout" && workingFolder.path !== undefined) {
        yield* moveToCheckout(found, "choice", workingFolder.path)
      } else if (awaitsWorkspaceFolder(found)) {
        yield* moveToWorkspaceStart(found)
      } else {
        // The user may have switched branches in the checkout since the session was created.
        yield* store.setBranch(
          sessionId,
          found.workingFolder,
          yield* git.currentBranch(found.workingFolder),
        )
      }
    }
    const title = titleFromMessage(text)
    if (title !== "") yield* store.setTitleIfUnset(sessionId, title)
    const session = (yield* store.findById(sessionId)) ?? found
    if (!found.started && title !== "") yield* (yield* FirstMessageReading).read(session, text)
    yield* (yield* ImageStore).save(sessionId, yield* Clock.currentTimeMillis, images)
    const parent = tellParent ? yield* parentToTell(found) : undefined
    yield* runs.send(session, {
      id: messageId,
      text,
      images,
      ...sentBy,
      ...(parent !== undefined && { parentToTell: parent }),
    })
    return (yield* store.findById(sessionId)) ?? session
  })
