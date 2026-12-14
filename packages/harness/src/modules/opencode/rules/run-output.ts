import * as Schema from "effect/Schema"
import { parseInlineConfig, recordAt } from "./inline-config.ts"

const COMPLETE_AGENT = "ivin-complete"

// An agent with no tools, so `opencode run` only answers the prompt.
export const completeTextConfig = (inherited: string | undefined) => {
  const config = parseInlineConfig(inherited)
  return JSON.stringify({
    ...config,
    agent: {
      ...recordAt(config, "agent"),
      [COMPLETE_AGENT]: {
        mode: "primary",
        description: "Answers one prompt for ivin",
        prompt: "Answer the prompt you are given.",
        tools: { "*": false },
      },
    },
  })
}

// --standalone: the background service would not read the agent from the environment.
export const completeTextArgs = (prompt: string) => [
  "run",
  "--standalone",
  "--archived",
  "--format",
  "json",
  "--agent",
  COMPLETE_AGENT,
  prompt,
]

const RunEvent = Schema.Union([
  Schema.Struct({ type: Schema.Literal("step_start") }),
  Schema.Struct({
    type: Schema.Literal("text"),
    part: Schema.Struct({ text: Schema.String }),
  }),
  Schema.Struct({
    type: Schema.Literal("error"),
    error: Schema.Struct({ message: Schema.optional(Schema.String) }),
  }),
])
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(RunEvent))

// The text of the last step `opencode run --format json` printed.
export const runResultOf = (
  stdout: string,
): { ok: true; text: string } | { ok: false; message: string } => {
  let texts: string[] | null = null
  for (const line of stdout.split("\n")) {
    const event = decode(line)
    if (event._tag === "None") continue
    const { value } = event
    if (value.type === "error")
      return { ok: false, message: value.error.message ?? "OpenCode failed to answer" }
    if (value.type === "step_start") texts = []
    else (texts ??= []).push(value.part.text)
  }
  if (texts === null || texts.length === 0)
    return { ok: false, message: `OpenCode printed no answer: ${stdout.trim().slice(0, 500)}` }
  return { ok: true, text: texts.join("") }
}
