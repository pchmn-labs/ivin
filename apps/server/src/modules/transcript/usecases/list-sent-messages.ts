import { Effect } from "effect"
import { sentMessages } from "../rules/sent-messages.ts"
import { TranscriptStore } from "./transcript-store.ts"

const LIMIT = 200

export const listSentMessages = (projectPath: string) =>
  Effect.gen(function* () {
    return sentMessages(yield* (yield* TranscriptStore).lastUserMessages(projectPath, LIMIT))
  })
