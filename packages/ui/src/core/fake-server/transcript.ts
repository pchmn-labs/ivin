import { sessionMessageOf } from "@ivin/contracts/session-message"
import { Effect, PubSub, Stream } from "effect"
import {
  AttachedFileRefused,
  TranscriptItemNotFound,
  TranscriptRpcs,
  type TranscriptItem,
  type TranscriptItemChange,
} from "@ivin/contracts/transcript"
import { isSubagentStep } from "../../modules/transcript/rules/turns.ts"
import { messageMarks } from "../../modules/transcript/rules/message-marks.ts"

export interface StoredImage {
  id: string
  sessionId: string
  bytes: number
  sentAt: number
  deleted: boolean
}

type TranscriptSessionInfo = { readonly id: string; readonly projectPath: string }

export interface FakeTranscriptOptions {
  readonly sessions?:
    | ReadonlyMap<string, TranscriptSessionInfo>
    | (() => ReadonlyMap<string, TranscriptSessionInfo>)
  readonly isTabOpen?: (sessionId: string) => boolean
}

export const fakeTranscriptSlice = (options: FakeTranscriptOptions = {}) => {
  const transcripts = new Map<string, Array<TranscriptItem>>()
  const pubsub = Effect.runSync(PubSub.unbounded<TranscriptItemChange>())
  const storedImages = new Map<string, StoredImage>()
  const fullToolCalls = new Map<string, TranscriptItem>()
  const attachableFiles = new Map<string, number | "folder" | "size">()

  const itemsOf = (sessionId: string) => {
    const items = transcripts.get(sessionId) ?? []
    transcripts.set(sessionId, items)
    return items
  }
  const publish = (item: TranscriptItem) => {
    itemsOf(item.sessionId).push(item)
    Effect.runSync(PubSub.publish(pubsub, { type: "upsert", item }))
  }
  const upsert = (item: TranscriptItem) => {
    Effect.runSync(PubSub.publish(pubsub, { type: "upsert", item }))
  }

  interface ImageSelection {
    readonly olderThanDays?: number | undefined
    readonly inactiveSessions?: boolean | undefined
  }
  const selectedImages = ({ olderThanDays, inactiveSessions }: ImageSelection) =>
    [...storedImages.values()].filter(
      (image) =>
        !image.deleted &&
        (olderThanDays === undefined || image.sentAt < Date.now() - olderThanDays * 86_400_000) &&
        (inactiveSessions !== true || !(options.isTabOpen?.(image.sessionId) ?? false)),
    )
  const spaceOf = (images: ReadonlyArray<{ bytes: number }>) => ({
    images: images.length,
    files: 0,
    bytes: images.reduce((sum, image) => sum + image.bytes, 0),
  })

  const getItems = ({
    sessionId,
    position,
    before,
    after,
  }: {
    sessionId: string
    position: number | null
    before: number
    after: number
  }) =>
    Effect.sync(() => {
      const items = itemsOf(sessionId).filter((item) => !isSubagentStep(item))
      const anchor =
        position === null ? items.length : items.findIndex((i) => i.position >= position)
      const start = Math.max(0, anchor - before)
      const end = position === null ? items.length : Math.min(items.length, anchor + after)
      return {
        items: items.slice(start, end),
        hasBefore: start > 0,
        hasAfter: end < items.length,
      }
    })

  const handlers = TranscriptRpcs.of({
    "transcript.getItems": getItems,
    "transcript.getItemPosition": ({
      sessionId,
      itemId,
    }: {
      sessionId: string
      itemId: string
    }) => {
      const item = itemsOf(sessionId).find((i) => i.id === itemId && !isSubagentStep(i))
      return item
        ? Effect.succeed(item.position)
        : Effect.fail(new TranscriptItemNotFound({ sessionId, itemId }))
    },
    "transcript.getTaskItems": ({
      sessionId,
      toolCallId,
    }: {
      sessionId: string
      toolCallId: string
    }) =>
      Effect.sync(() =>
        itemsOf(sessionId).filter(
          (item) => "parentToolCallId" in item && item.parentToolCallId === toolCallId,
        ),
      ),
    "transcript.getToolCall": ({ sessionId, itemId }: { sessionId: string; itemId: string }) => {
      const item =
        fullToolCalls.get(`${sessionId}\n${itemId}`) ??
        itemsOf(sessionId).find((candidate) => candidate.id === itemId)
      return item?.type === "tool_call"
        ? Effect.succeed(item)
        : Effect.fail(new TranscriptItemNotFound({ sessionId, itemId }))
    },
    "transcript.watchUsage": ({ sessionId }: { sessionId: string }) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(pubsub)
          const total = () => {
            const usages = itemsOf(sessionId).filter((item) => item.type === "usage")
            return usages.length === 0
              ? null
              : {
                  contextTokens: usages.at(-1)!.inputTokens,
                  contextSize: null,
                  model: null,
                  inputTokens: usages.reduce((sum, u) => sum + u.inputTokens, 0),
                  outputTokens: usages.reduce((sum, u) => sum + u.outputTokens, 0),
                  cacheReadTokens: 0,
                  cacheWriteTokens: 0,
                  costUsd: usages.some((u) => u.costUsd !== null)
                    ? usages.reduce((sum, u) => sum + (u.costUsd ?? 0), 0)
                    : null,
                }
          }
          return Stream.make(total()).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter(
                  (change) =>
                    change.type === "upsert" &&
                    change.item.sessionId === sessionId &&
                    change.item.type === "usage",
                ),
                Stream.map(total),
              ),
            ),
          )
        }),
      ),
    "transcript.listImages": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() =>
        itemsOf(sessionId).flatMap((item) =>
          item.type === "message" && item.role === "user"
            ? item.images.map((image) => ({ ...image, messageId: item.id, messageText: item.text }))
            : [],
        ),
      ),
    "transcript.listUserMessages": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => messageMarks([], itemsOf(sessionId))),
    "transcript.listSessionMessages": ({
      sessionId,
      peerId,
    }: {
      sessionId: string
      peerId: string
    }) =>
      Effect.sync(() =>
        itemsOf(sessionId)
          .flatMap((item) => sessionMessageOf(item) ?? [])
          .filter((message) => message.peerId === peerId),
      ),
    "transcript.listSentMessages": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() => {
        const sessions =
          typeof options.sessions === "function" ? options.sessions() : options.sessions
        return [...(sessions?.values() ?? [])]
          .filter((session) => session.projectPath === projectPath)
          .flatMap((session) =>
            itemsOf(session.id).flatMap((item, index) =>
              item.type === "message" && item.role === "user"
                ? [{ item, index, sessionId: session.id }]
                : [],
            ),
          )
          .sort((a, b) => b.item.at - a.item.at || b.index - a.index)
          .map(({ item, sessionId }) => ({
            id: item.id,
            sessionId,
            text: item.text,
            images: item.images,
          }))
      }),
    "transcript.attachFile": ({ sessionId, path }: { sessionId: string; path: string }) => {
      const found = attachableFiles.get(path)
      const name = path.slice(path.lastIndexOf("/") + 1)
      return typeof found === "number"
        ? Effect.succeed({ path: `/data/files/${sessionId}/${name}`, bytes: found })
        : Effect.fail(new AttachedFileRefused({ name, reason: found ?? "unreadable" }))
    },
    "transcript.getImageSpace": (selection: ImageSelection) =>
      Effect.sync(() => spaceOf(selectedImages(selection))),
    "transcript.deleteImages": (selection: ImageSelection) =>
      Effect.sync(() => {
        const kept = selectedImages(selection)
        for (const image of kept) image.deleted = true
        return { ...spaceOf(kept), imageIds: kept.map((image) => image.id) }
      }),
    "transcript.watchItems": ({ sessionId, before }: { sessionId: string; before: number }) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(pubsub)
          const page = yield* getItems({ sessionId, position: null, before, after: 0 })
          return Stream.make({ type: "page" as const, page }).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter(
                  (change) =>
                    (change.type === "upsert"
                      ? change.item.sessionId
                      : change.type === "delta"
                        ? change.sessionId
                        : sessionId) === sessionId,
                ),
              ),
            ),
          )
        }),
      ),
  })

  return {
    group: TranscriptRpcs,
    handlers,
    shared: {
      itemsOf,
      publish,
      upsert,
      deleteSession: (sessionId: string) => void transcripts.delete(sessionId),
      recordStoredImage: (image: StoredImage) => void storedImages.set(image.id, image),
    },
    controls: {
      // Adds an item to a transcript as the server would, and streams it to watchers.
      pushItem: publish,
      // Streams any change (a delta, say) to watchers without storing it.
      pushChange: (change: TranscriptItemChange) =>
        void Effect.runSync(PubSub.publish(pubsub, change)),
      seedItems: (sessionId: string, items: ReadonlyArray<TranscriptItem>) =>
        void itemsOf(sessionId).push(...items),
      // The whole tool call `transcript.getToolCall` returns for a shortened item seeded by `seedItems`.
      seedFullToolCall: (sessionId: string, item: TranscriptItem) =>
        void fullToolCalls.set(`${sessionId}\n${item.id}`, item),
      // Stored images, as `transcript.getImageSpace` and `transcript.deleteImages` see them.
      seedStoredImages: (
        images: ReadonlyArray<{ id: string; sessionId: string; bytes: number; sentAt: number }>,
      ) => {
        for (const image of images) storedImages.set(image.id, { ...image, deleted: false })
      },
      // What `transcript.attachFile` finds at a path: a file's size, or why it is refused; else unreadable.
      attachableFiles,
    },
  }
}
