import * as Schema from "effect/Schema"

const COMPACT_COMMAND = /^\/compact(\s|$)/

const PromptParams = Schema.Struct({
  prompt: Schema.Array(
    Schema.Struct({
      type: Schema.String,
      text: Schema.optional(Schema.String),
      annotations: Schema.optional(
        Schema.Struct({ audience: Schema.optional(Schema.Array(Schema.String)) }),
      ),
    }),
  ),
})
const decodePromptParams = Schema.decodeUnknownOption(PromptParams)

// An agent runs a slash command only when it is the whole prompt the user wrote.
export const asksToCompact = (params: unknown): boolean => {
  const decoded = decodePromptParams(params)
  if (decoded._tag === "None") return false
  const written = decoded.value.prompt.filter((block) => {
    const audience = block.annotations?.audience
    return audience === undefined || !audience.every((who) => who === "assistant")
  })
  const [only] = written
  return (
    written.length === 1 && only?.type === "text" && COMPACT_COMMAND.test(only.text?.trim() ?? "")
  )
}

const CompactionUpdate = Schema.Struct({
  update: Schema.Struct({
    sessionUpdate: Schema.Literal("session_info_update"),
    _meta: Schema.Struct({
      "opencode/compaction": Schema.Struct({
        status: Schema.String,
        reason: Schema.optional(Schema.String),
        error: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
      }),
    }),
  }),
})
const decodeCompactionUpdate = Schema.decodeUnknownOption(CompactionUpdate)

export type CompactionStep =
  | { readonly type: "started"; readonly auto: boolean }
  | {
      readonly type: "ended"
      readonly outcome: "completed" | "failed"
      readonly reason: string | null
    }

// OpenCode reports its compactions in an extension of `session_info_update`.
export const compactionStepOf = (params: unknown): CompactionStep | null => {
  const decoded = decodeCompactionUpdate(params)
  if (decoded._tag === "None") return null
  const { status, reason, error } = decoded.value.update._meta["opencode/compaction"]
  if (status === "started") return { type: "started", auto: reason !== "manual" }
  if (status === "completed") return { type: "ended", outcome: "completed", reason: null }
  if (status === "failed")
    return { type: "ended", outcome: "failed", reason: error?.message ?? null }
  return null
}
