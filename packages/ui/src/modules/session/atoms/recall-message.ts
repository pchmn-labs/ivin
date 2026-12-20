import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { strongFamily } from "@ivin/state/strong-family"
import { Effect, Semaphore } from "effect"
import { Atom } from "effect/reactivity"
import type { ActionFailure } from "@ivin/plugin-api/ui"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { readStoredImage } from "./read-stored-image.ts"
import { emptyDraft, nextImageNumber, withUnreadMessages } from "../rules/draft.ts"
import {
  isRecalled,
  recallListFailure,
  sameDraft,
  unreadImagesFailure,
  type Recall,
  type RecallDirection,
} from "../rules/recall.ts"
import { draftOf } from "./draft.ts"

export const recalls = makeKeyedValues<Recall | null>(null)

export const recallOf = recalls.of

export const recallFailures = makeKeyedValues<ActionFailure | null>(null)

export const recallFailureOf = recallFailures.of

const step = Effect.fnUntraced(function* (
  sessionId: string,
  projectPath: string,
  lastImageNumber: number,
  direction: RecallDirection,
) {
  const draftAtom = draftOf(sessionId)
  const recallAtom = recallOf(sessionId)
  const failureAtom = recallFailureOf(sessionId)
  yield* Atom.set(failureAtom, null)
  const draft = yield* Atom.get(draftAtom)
  let recall = yield* Atom.get(recallAtom)
  if (!isRecalled(recall, draft)) recall = null
  if (recall === null) {
    yield* Atom.set(recallAtom, null)
    if (direction === "newer") return
    const client = yield* rpcClient(TranscriptRpcs)
    const messages = yield* client["transcript.listSentMessages"]({ projectPath }).pipe(
      Effect.catchCause(() => Effect.succeed(null)),
    )
    if (messages === null) return yield* Atom.set(failureAtom, recallListFailure)
    if (!sameDraft(draft, yield* Atom.get(draftAtom))) return
    // Kept even empty, so ↑ asks the server again only once the draft changes.
    recall = { messages, index: -1, saved: draft, shown: draft }
    yield* Atom.set(recallAtom, recall)
  }
  const index = recall.index + (direction === "older" ? 1 : -1)
  if (index >= recall.messages.length) return
  if (index < 0) {
    yield* Atom.set(recallAtom, null)
    return yield* Atom.set(draftAtom, recall.saved)
  }
  const message = recall.messages[index]!
  const images = yield* Effect.forEach(
    message.images,
    (image) =>
      image.deleted === true
        ? Effect.succeed({ number: image.number, image: null, unread: false })
        : readStoredImage(message.sessionId, image).pipe(
            Effect.map((read) => ({ number: image.number, image: read, unread: read === null })),
          ),
    { concurrency: 4 },
  )
  const firstFree = nextImageNumber(lastImageNumber, recall.saved)
  const shown = withUnreadMessages(emptyDraft, firstFree - 1, [{ text: message.text, images }])
  // The user typed while the images were read.
  if (!sameDraft(recall.shown, yield* Atom.get(draftAtom))) return
  yield* Atom.set(recallAtom, { ...recall, index, shown })
  yield* Atom.set(draftAtom, shown)
  const unread = images.filter((image) => image.unread).length
  if (unread > 0) yield* Atom.set(failureAtom, unreadImagesFailure(unread))
})

// One step at a time, so each press of a key moves one message even while the last one loads.
export const recallMessageOf = strongFamily((sessionId: string) => {
  const oneAtATime = Semaphore.makeUnsafe(1)
  return serverRuntime
    .fn<{
      readonly projectPath: string
      readonly lastImageNumber: number
      readonly direction: RecallDirection
    }>()(
      ({ projectPath, lastImageNumber, direction }) =>
        oneAtATime.withPermits(1)(step(sessionId, projectPath, lastImageNumber, direction)),
      { concurrent: true },
    )
    .pipe(Atom.keepAlive)
})
