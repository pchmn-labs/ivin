import { strongFamily } from "@ivin/state/strong-family"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import type { ImageRef } from "@ivin/contracts/transcript"
import type { ActionFailure, DraftImage } from "@ivin/plugin-api/ui"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { storedImageUrl } from "../../transcript/rules/image-url.ts"
import { bytesToBase64, emptyDraft, nextImageNumber, withUnreadMessages } from "../rules/draft.ts"
import {
  isRecalled,
  sameDraft,
  recallListFailure,
  unreadImagesFailure,
  type Recall,
  type RecallDirection,
} from "../rules/recall.ts"
import { draftOf } from "./draft.ts"

export const recallOf = strongFamily((_sessionId: string) =>
  Atom.make<Recall | null>(null).pipe(Atom.keepAlive),
)

export const recallFailureOf = strongFamily((_sessionId: string) =>
  Atom.make<ActionFailure | null>(null).pipe(Atom.keepAlive),
)

const readImage = (sessionId: string, image: ImageRef) =>
  Effect.tryPromise(async (signal): Promise<DraftImage> => {
    const response = await fetch(storedImageUrl(sessionId, image), { signal })
    if (!response.ok) throw new Error(`image ${image.id}: ${response.status}`)
    return {
      id: crypto.randomUUID(),
      number: image.number,
      mediaType: image.mediaType,
      base64: bytesToBase64(new Uint8Array(await response.arrayBuffer())),
      name: "Image",
    }
  }).pipe(Effect.orElseSucceed(() => null))

// A call made while the last one still reads its images replaces it, from the index it reached.
export const recallMessageOf = strongFamily((sessionId: string) =>
  serverRuntime
    .fn<{
      readonly projectPath: string
      readonly lastImageNumber: number
      readonly direction: RecallDirection
    }>()(
      Effect.fnUntraced(function* ({ projectPath, lastImageNumber, direction }) {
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
          const client = yield* ServerClient
          const messages = yield* client["transcript.listSentMessages"]({ projectPath }).pipe(
            Effect.catchCause(() => Effect.succeed(null)),
          )
          if (messages === null) return yield* Atom.set(failureAtom, recallListFailure)
          if (!sameDraft(draft, yield* Atom.get(draftAtom))) return
          recall = { messages, index: -1, saved: draft, shown: draft, direction }
        }
        const index = recall.index + (direction === "older" ? 1 : -1)
        if (index >= recall.messages.length) return
        if (index < 0) {
          yield* Atom.set(recallAtom, null)
          return yield* Atom.set(draftAtom, recall.saved)
        }
        const reached: Recall = { ...recall, index, direction }
        yield* Atom.set(recallAtom, reached)
        const message = recall.messages[index]!
        const images = yield* Effect.forEach(
          message.images,
          (image) =>
            image.deleted === true
              ? Effect.succeed({ number: image.number, image: null, unread: false })
              : readImage(message.sessionId, image).pipe(
                  Effect.map((read) => ({
                    number: image.number,
                    image: read,
                    unread: read === null,
                  })),
                ),
          { concurrency: 4 },
        )
        const firstFree = nextImageNumber(lastImageNumber, recall.saved)
        const shown = withUnreadMessages(emptyDraft, firstFree - 1, [
          { text: message.text, images },
        ])
        // The user typed while the images were read.
        if (!isRecalled(reached, yield* Atom.get(draftAtom))) return
        yield* Atom.set(draftAtom, shown)
        yield* Atom.set(recallAtom, { ...reached, shown })
        const unread = images.filter((image) => image.unread).length
        if (unread > 0) yield* Atom.set(failureAtom, unreadImagesFailure(unread))
      }),
    )
    .pipe(Atom.keepAlive),
)
