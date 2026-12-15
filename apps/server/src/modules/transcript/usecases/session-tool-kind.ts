import type { ToolKind } from "@ivin/contracts/transcript"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import { TranscriptStore } from "./transcript-store.ts"

const unknownTool = (): ToolKind => "other"

// The tool table of the session's harness; a harness this server does not run knows no tool.
export const sessionToolKind = (sessionId: string) =>
  Effect.gen(function* () {
    const harness = yield* (yield* TranscriptStore).harnessOf(sessionId)
    const provider = harness === null ? null : (yield* Harnesses).of(harness)
    return provider?.toolKind ?? unknownTool
  })
