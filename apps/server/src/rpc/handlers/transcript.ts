import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Layer } from "effect"
import { layerFsAttachedFileStore } from "../../modules/transcript/adapters/fs-attached-file-store.ts"
import { layerFsImageStore } from "../../modules/transcript/adapters/fs-image-store.ts"
import { layerSqliteTranscriptStore } from "../../modules/transcript/adapters/sqlite-transcript-store.ts"
import { attachFile } from "../../modules/transcript/usecases/attach-file.ts"
import { deleteImages } from "../../modules/transcript/usecases/delete-images.ts"
import { getImageSpace } from "../../modules/transcript/usecases/get-image-space.ts"
import { getItemPosition } from "../../modules/transcript/usecases/get-item-position.ts"
import { getItems } from "../../modules/transcript/usecases/get-items.ts"
import { getTaskItems } from "../../modules/transcript/usecases/get-task-items.ts"
import { getToolCall } from "../../modules/transcript/usecases/get-tool-call.ts"
import { layerItemFeed } from "../../modules/transcript/usecases/item-feed.ts"
import { listImages } from "../../modules/transcript/usecases/list-images.ts"
import { listSentMessages } from "../../modules/transcript/usecases/list-sent-messages.ts"
import { listSessionMessages } from "../../modules/transcript/usecases/list-session-messages.ts"
import { listUserMessages } from "../../modules/transcript/usecases/list-user-messages.ts"
import { SessionsWithTab } from "../../modules/transcript/usecases/sessions-with-tab.ts"
import { watchItems } from "../../modules/transcript/usecases/watch-items.ts"
import { watchUsage } from "../../modules/transcript/usecases/watch-usage.ts"
import { logFailures } from "./log-failures.ts"

export const layerTranscriptAdapters = Layer.mergeAll(
  layerSqliteTranscriptStore,
  layerFsImageStore,
  layerFsAttachedFileStore,
  layerItemFeed,
)

export const layerTranscriptServices = layerTranscriptAdapters

export const layerTranscriptNoopPorts = Layer.succeed(SessionsWithTab)({
  ids: Effect.succeed([]),
})

export const transcriptHandlers = TranscriptRpcs.toLayer(
  logFailures(
    TranscriptRpcs.of({
      "transcript.getItems": ({ sessionId, position, before, after }) =>
        getItems(sessionId, position, before, after),
      "transcript.getItemPosition": ({ sessionId, itemId }) => getItemPosition(sessionId, itemId),
      "transcript.watchItems": ({ sessionId, before }) => watchItems(sessionId, before),
      "transcript.watchUsage": ({ sessionId }) => watchUsage(sessionId),
      "transcript.getTaskItems": ({ sessionId, toolCallId }) => getTaskItems(sessionId, toolCallId),
      "transcript.getToolCall": ({ sessionId, itemId }) => getToolCall(sessionId, itemId),
      "transcript.listImages": ({ sessionId }) => listImages(sessionId),
      "transcript.listUserMessages": ({ sessionId }) => listUserMessages(sessionId),
      "transcript.listSessionMessages": ({ sessionId, peerId }) =>
        listSessionMessages(sessionId, peerId),
      "transcript.listSentMessages": ({ projectPath }) => listSentMessages(projectPath),
      "transcript.getImageSpace": (selection) => getImageSpace(selection),
      "transcript.deleteImages": (selection) => deleteImages(selection),
      "transcript.attachFile": ({ sessionId, path }) =>
        // Interrupted mid-copy, the session check after it would not run.
        Effect.uninterruptible(attachFile(sessionId, path)),
    }),
  ),
)
