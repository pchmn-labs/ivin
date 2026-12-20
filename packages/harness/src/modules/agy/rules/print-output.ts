import * as Schema from "effect/Schema"

const SMALL_MODEL = "gemini-4-hydrogen"

export const completeTextArgs = (prompt: string) => [
  "--output-format",
  "json",
  "--model",
  SMALL_MODEL,
  "--effort",
  "low",
  "--disable-slash-commands",
  `--print=${prompt}`,
]

const PrintResult = Schema.Struct({
  status: Schema.optional(Schema.String),
  response: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
})
const decodePrintResult = Schema.decodeUnknownOption(PrintResult)

export type PrintOutcome =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly message: string }

export const printResultOf = (stdout: string): PrintOutcome => {
  const trimmed = stdout.trim()
  if (trimmed === "") return { ok: false, message: "Antigravity returned no reply" }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { ok: false, message: "Antigravity returned an unreadable reply" }
  }
  const decoded = decodePrintResult(parsed)
  if (decoded._tag === "None")
    return { ok: false, message: "Antigravity returned an unexpected reply" }
  const { status, response, error } = decoded.value
  if (status !== undefined && status !== "SUCCESS") {
    return { ok: false, message: error ?? `Antigravity failed (${status})` }
  }
  const text = response?.trim() ?? ""
  return text === ""
    ? { ok: false, message: error ?? "Antigravity returned an empty reply" }
    : { ok: true, text }
}
