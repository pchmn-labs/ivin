import { SessionRpcs } from "@ivin/contracts/session"
import { Cause, Effect } from "effect"
import { Atom } from "effect/reactivity"
import type { Draft } from "@ivin/plugin-api/ui"
import type { Session, PendingMessage, WorkingFolderChoice } from "@ivin/contracts/session"
import type { ImageData, TranscriptItem } from "@ivin/contracts/transcript"
import { optimistic } from "@ivin/state/optimistic"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { transcriptOf } from "../../transcript/atoms/get-items.ts"
import { forgetSentImages, rememberSentImages } from "../../transcript/atoms/sent-images.ts"
import { draftImages, emptyDraft } from "../rules/draft.ts"
import { sendMessageFailure } from "../rules/failure-message.ts"
import { draftOf } from "./draft.ts"
import { sessionsOf } from "./list-sessions.ts"
import { recallOf } from "./recall-message.ts"
import { sendFailureOf } from "./send-failure.ts"

export const sendMessageAtom = serverRuntime
  .fn<{
    readonly projectPath: string
    readonly sessionId: string
    readonly draft: Draft
    readonly workingFolder?: WorkingFolderChoice
    readonly tellParent?: boolean
  }>()(
    Effect.fnUntraced(function* (
      { projectPath, sessionId, draft, workingFolder, tellParent },
      get,
    ) {
      const client = yield* rpcClient(SessionRpcs)
      const text = draft.text
      const images: ReadonlyArray<ImageData> = draftImages(draft).map(
        ({ id, number, mediaType, base64 }) => ({ id, number, mediaType, base64 }),
      )
      const sessions = sessionsOf(projectPath)
      const transcript = transcriptOf(sessionId)
      const messageId = crypto.randomUUID()
      const unsent: PendingMessage = {
        id: messageId,
        text,
        images: images.map(({ id, number, mediaType }) => ({ id, number, mediaType })),
      }
      const session = yield* sessions.get(sessionId)
      const working = session?.status === "working" || session?.status === "waiting"

      const changePending = (
        change: (pending: Session["pendingMessages"]) => Session["pendingMessages"],
      ) =>
        Effect.gen(function* () {
          const current = yield* sessions.get(sessionId)
          if (current) {
            yield* sessions.upsert([
              { ...current, pendingMessages: change(current.pendingMessages) },
            ])
          }
        })

      const makesWorktree = session?.started === false && workingFolder?.kind === "new_worktree"
      const lastId = get.registry.get(transcript.list.ids).at(-1)
      const last = lastId === undefined ? undefined : yield* transcript.list.get(lastId)
      const shown: TranscriptItem = {
        ...unsent,
        sessionId,
        // The server numbers a session's items from 1; a new worktree's folder line comes before the message.
        position: (last?.position ?? 0) + (makesWorktree ? 2 : 1),
        at: Date.now(),
        type: "message",
        role: "user",
        steer: false,
      }
      const removeShown = Effect.gen(function* () {
        if ((yield* transcript.list.get(messageId)) === shown) {
          yield* transcript.list.remove(messageId)
        }
      })
      rememberSentImages(images)
      const setStatus = (from: Session["status"], to: Session["status"]) =>
        Effect.gen(function* () {
          const current = yield* sessions.get(sessionId)
          if (current?.status === from) yield* sessions.upsert([{ ...current, status: to }])
        })
      const statusBefore = session?.status ?? "idle"

      const update = working
        ? {
            apply: changePending((pending) => [...pending, unsent]),
            rollback: changePending((pending) => pending.filter((m) => m.id !== messageId)),
            reconcile: (answer: Session) => sessions.upsert([answer]),
          }
        : {
            apply: transcript.list
              .upsert([shown])
              .pipe(
                Effect.andThen(
                  makesWorktree ? setStatus(statusBefore, "preparing_worktree") : Effect.void,
                ),
              ),
            // The server may have stored the message already, and its item then replaced the shown one.
            rollback: removeShown.pipe(
              Effect.andThen(
                makesWorktree ? setStatus("preparing_worktree", statusBefore) : Effect.void,
              ),
            ),
            reconcile: (answer: Session) =>
              sessions
                .upsert([answer])
                .pipe(
                  Effect.andThen(
                    answer.pendingMessages.some((m) => m.id === messageId)
                      ? removeShown
                      : Effect.void,
                  ),
                ),
          }

      yield* Atom.set(sendFailureOf(sessionId), null)
      if ((yield* Atom.get(draftOf(sessionId))).text === text) {
        yield* Atom.set(draftOf(sessionId), emptyDraft)
        // The message may come back on Escape; it is then the user's draft, not a recalled one.
        yield* Atom.set(recallOf(sessionId), null)
      }
      // Each send records its own failure: a result shared between sends would blame the wrong one.
      yield* optimistic<Session>(update)(
        client["session.sendMessage"]({
          sessionId,
          messageId,
          text,
          ...(images.length > 0 && { images }),
          ...(workingFolder && { workingFolder }),
          ...(tellParent !== undefined && { tellParent }),
        }),
      ).pipe(
        Effect.ensuring(Effect.sync(() => forgetSentImages(images))),
        Effect.asVoid,
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.void
            : Atom.set(sendFailureOf(sessionId), {
                ...sendMessageFailure(Cause.squash(cause)),
                draft,
              }).pipe(
                // Text typed since the send is newer than the failed message, so it wins.
                Effect.andThen(
                  Atom.update(draftOf(sessionId), (current) =>
                    current.text === "" ? draft : current,
                  ),
                ),
              ),
        ),
      )
    }),
    // A second message sent before the first is answered would otherwise cancel the first.
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)
