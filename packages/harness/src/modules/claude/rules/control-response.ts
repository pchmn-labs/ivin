import type { QuestionAnswer } from "@ivin/contracts/transcript"
import * as Schema from "effect/Schema"

const responseLine = (requestId: string, response: unknown): string =>
  JSON.stringify({
    type: "control_response",
    response: { subtype: "success", request_id: requestId, response },
  })

const deny = (message: string) => ({ behavior: "deny", message })

export const approvalResponseLine = (requestId: string, allow: boolean, input: unknown): string =>
  responseLine(
    requestId,
    allow ? { behavior: "allow", updatedInput: input } : deny("The user denied this tool use."),
  )

export const questionResponseLine = (
  requestId: string,
  input: unknown,
  answers: readonly QuestionAnswer[] | null,
): string =>
  responseLine(
    requestId,
    answers === null
      ? deny("The user declined to answer.")
      : {
          behavior: "allow",
          updatedInput: {
            ...(input as object),
            answers: Object.fromEntries(
              answers.map(({ question, choices }) => [question, choices.join(", ")]),
            ),
          },
        },
  )

// A control request too long to read still names its request id in its head, so Claude is not left waiting.
export const tooLongRequestLine = (line: unknown): string | null => {
  if (typeof line !== "object" || line === null || !("tooLong" in line) || !("head" in line))
    return null
  const head = String(line.head)
  if (!/"type"\s*:\s*"control_request"/.test(head)) return null
  const requestId = /"request_id"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(head)?.[1]
  if (requestId === undefined) return null
  return responseLine(
    JSON.parse(`"${requestId}"`) as string,
    deny(`ivin could not read this request: it was ${String(line.tooLong)} bytes long.`),
  )
}

export const withdrawRequestLine = (requestId: string, messageId: string): string =>
  JSON.stringify({
    type: "control_request",
    request_id: requestId,
    request: { subtype: "cancel_async_message", message_uuid: messageId },
  })

const WithdrawResponse = Schema.Struct({
  type: Schema.Literal("control_response"),
  response: Schema.Union([
    Schema.Struct({
      subtype: Schema.Literal("success"),
      request_id: Schema.String,
      response: Schema.Struct({ cancelled: Schema.Boolean }),
    }),
    Schema.Struct({
      subtype: Schema.Literal("error"),
      request_id: Schema.String,
      error: Schema.optional(Schema.String),
    }),
  ]),
})

const decodeWithdrawResponse = Schema.decodeUnknownOption(WithdrawResponse)

// Undefined: the line answers no withdraw request; a string is Claude Code's refusal.
export const withdrawResponse = (
  line: unknown,
): { readonly requestId: string; readonly result: boolean | string } | undefined => {
  if ((line as { type?: unknown } | null | undefined)?.type !== "control_response") return undefined
  const decoded = decodeWithdrawResponse(line)
  if (decoded._tag === "None") return undefined
  const { response } = decoded.value
  return {
    requestId: response.request_id,
    result:
      response.subtype === "success"
        ? response.response.cancelled
        : (response.error ?? "Claude Code refused to withdraw the message"),
  }
}
