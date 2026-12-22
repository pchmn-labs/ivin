import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import type { HarnessTools } from "../rules/derive-items.ts"
import { TranscriptStore } from "./transcript-store.ts"

const unknownTools: HarnessTools = { toolKind: () => "other", todoChange: () => null }

// How the session's harness reads its tool calls; a harness this server does not run knows no tool.
export const sessionTools = (sessionId: string) =>
  Effect.gen(function* () {
    const harness = yield* (yield* TranscriptStore).harnessOf(sessionId)
    const provider = harness === null ? null : (yield* Harnesses).of(harness)
    return provider ?? unknownTools
  })
