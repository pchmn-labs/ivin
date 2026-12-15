import type { HarnessOutput } from "@ivin/contracts/transcript"
import * as Schema from "effect/Schema"
import { ConfigOption, configOptionsOf, currentValue } from "./config-options.ts"

// One JSON-RPC message, as either side wrote it.
export interface AcpMessage {
  readonly id?: number | string | null
  readonly method?: string
  readonly params?: unknown
  readonly result?: unknown
  readonly error?: unknown
}

export type AcpSide = "client" | "agent"

const ToolCallFields = {
  toolCallId: Schema.String,
  // OpenCode names the tool besides the ACP title, which it rewrites once the input is known.
  name: Schema.optional(Schema.String),
  title: Schema.optional(Schema.NullOr(Schema.String)),
  kind: Schema.optional(Schema.NullOr(Schema.String)),
  status: Schema.optional(Schema.NullOr(Schema.String)),
  rawInput: Schema.optional(Schema.Unknown),
  rawOutput: Schema.optional(Schema.Unknown),
  content: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
}
const ToolCall = Schema.Struct(ToolCallFields)
type ToolCall = typeof ToolCall.Type

const Update = Schema.Union([
  Schema.Struct({
    sessionUpdate: Schema.Literals(["agent_message_chunk", "agent_thought_chunk"]),
    messageId: Schema.optional(Schema.NullOr(Schema.String)),
    content: Schema.Unknown,
  }),
  Schema.Struct({
    sessionUpdate: Schema.Literals(["tool_call", "tool_call_update"]),
    ...ToolCallFields,
  }),
  Schema.Struct({
    sessionUpdate: Schema.Literal("usage_update"),
    used: Schema.Number,
    size: Schema.optional(Schema.NullOr(Schema.Number)),
  }),
  Schema.Struct({
    sessionUpdate: Schema.Literal("config_option_update"),
    configOptions: Schema.Array(ConfigOption),
  }),
])
const decodeUpdate = Schema.decodeUnknownOption(Schema.Struct({ update: Update }))

const PermissionRequest = Schema.Struct({ toolCall: ToolCall })
const decodePermission = Schema.decodeUnknownOption(PermissionRequest)

const PromptResult = Schema.Struct({
  stopReason: Schema.String,
  usage: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        inputTokens: Schema.Number,
        outputTokens: Schema.Number,
        cachedReadTokens: Schema.optional(Schema.NullOr(Schema.Number)),
        cachedWriteTokens: Schema.optional(Schema.NullOr(Schema.Number)),
      }),
    ),
  ),
})
const decodePromptResult = Schema.decodeUnknownOption(PromptResult)

const ErrorBody = Schema.Struct({ message: Schema.String })
const decodeError = Schema.decodeUnknownOption(ErrorBody)

const STOP_ERRORS: Readonly<Record<string, string>> = {
  max_tokens: "The agent stopped at its output token limit.",
  max_turn_requests: "The agent stopped at its limit of model requests for one turn.",
  refusal: "The agent refused to go on.",
}

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined

const textOf = (content: unknown): string => {
  const text = field(content, "text")
  return field(content, "type") === "text" && typeof text === "string" ? text : ""
}

const outputOf = (call: Pick<ToolCall, "content" | "rawOutput">): string => {
  const texts = (call.content ?? []).map((item) =>
    field(item, "type") === "content" ? textOf(field(item, "content")) : "",
  )
  const text = texts.filter((piece) => piece !== "").join("\n")
  const raw = field(call.rawOutput, "output")
  return text === "" && typeof raw === "string" ? raw : text
}

const hasInput = (input: unknown) =>
  input !== undefined &&
  input !== null &&
  !(typeof input === "object" && Object.keys(input).length === 0)

interface CallState {
  readonly toolCallId: string
  readonly name: string
  input: unknown
  // An agent may send the output in one update and the final status in another.
  output: Pick<ToolCall, "content" | "rawOutput">
  raw: Record<string, unknown>
  started: boolean
  ended: boolean
}

interface Block {
  readonly kind: "assistant_text" | "thinking"
  readonly messageId: string | null
  text: string
  readonly raw: unknown[]
}

export interface AcpDecoder {
  readonly client: (message: AcpMessage) => HarnessOutput[]
  readonly agent: (message: AcpMessage) => HarnessOutput[]
}

const keyOf = (id: number | string) => String(id)

// Turns the messages of one agent process, in the order they were written, into harness outputs.
// `requestPrefix` makes the agent's request ids, which restart with each process, unique to this run.
export const acpDecoder = (requestPrefix = ""): AcpDecoder => {
  const prompts = new Set<string>()
  const calls = new Map<string, CallState>()
  let block: Block | null = null
  let model: string | null = null
  let contextWindow: number | null = null
  // OpenCode also ends a turn as cancelled when the user rejects a tool call.
  let cancelSent = false

  const flush = (): HarnessOutput[] => {
    const done = block
    block = null
    if (done === null || done.text === "") return []
    return [{ type: done.kind, text: done.text, raw: done.raw }]
  }

  const chunk = (
    kind: Block["kind"],
    messageId: string | null,
    text: string,
    update: unknown,
  ): HarnessOutput[] => {
    if (text === "") return []
    const out = block && (block.kind !== kind || block.messageId !== messageId) ? flush() : []
    block ??= { kind, messageId, text: "", raw: [] }
    block.text += text
    block.raw.push(update)
    return [...out, { type: "delta", kind, text }]
  }

  const callOf = (update: ToolCall): CallState => {
    const known = calls.get(update.toolCallId)
    const call = known ?? {
      toolCallId: update.toolCallId,
      name: update.name ?? update.title ?? "tool",
      input: {},
      output: {},
      raw: {},
      started: false,
      ended: false,
    }
    calls.set(update.toolCallId, call)
    if (hasInput(update.rawInput)) call.input = update.rawInput
    // An empty list clears the output; an update without content keeps it.
    if (update.content != null) call.output = { ...call.output, content: update.content }
    if (update.rawOutput !== undefined)
      call.output = { ...call.output, rawOutput: update.rawOutput }
    call.raw = { ...call.raw, ...update }
    return call
  }

  const start = (call: CallState): HarnessOutput[] => {
    if (call.started) return []
    call.started = true
    return [
      {
        type: "tool_call",
        toolCallId: call.toolCallId,
        name: call.name,
        input: call.input,
        raw: call.raw,
      },
    ]
  }

  const toolUpdate = (update: ToolCall): HarnessOutput[] => {
    const call = callOf(update)
    const out = flush()
    const { status } = update
    if (status === "in_progress" || status === "completed" || status === "failed")
      out.push(...start(call))
    if ((status === "completed" || status === "failed") && !call.ended) {
      call.ended = true
      out.push({
        type: "tool_result",
        toolCallId: call.toolCallId,
        output: outputOf(call.output),
        isError: status === "failed",
        raw: update,
      })
    }
    return out
  }

  const learnModel = (options: readonly ConfigOption[] | null) => {
    if (options !== null) model = currentValue(options, "model") ?? model
  }

  const promptEnded = (message: AcpMessage): HarnessOutput[] => {
    const out = flush()
    const error = decodeError(message.error)
    if (message.error !== undefined) {
      out.push({
        type: "error",
        message: error._tag === "Some" ? error.value.message : "The agent failed the turn.",
        raw: message,
      })
    }
    const result = decodePromptResult(message.result)
    if (result._tag === "Some") {
      const { stopReason, usage } = result.value
      if (stopReason === "cancelled" && cancelSent) out.push({ type: "interruption", raw: message })
      const stopError = STOP_ERRORS[stopReason]
      if (stopError !== undefined) out.push({ type: "error", message: stopError, raw: message })
      if (usage) {
        out.push({
          type: "usage",
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          cacheReadTokens: usage.cachedReadTokens ?? 0,
          cacheWriteTokens: usage.cachedWriteTokens ?? 0,
          costUsd: null,
          contextSize: contextWindow,
          model,
          raw: message,
        })
      }
    }
    out.push({ type: "status", status: "idle", raw: message })
    cancelSent = false
    return out
  }

  const sessionUpdate = (params: unknown): HarnessOutput[] => {
    const decoded = decodeUpdate(params)
    if (decoded._tag === "None") return []
    const { update } = decoded.value
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        return chunk("assistant_text", update.messageId ?? null, textOf(update.content), update)
      case "agent_thought_chunk":
        return chunk("thinking", update.messageId ?? null, textOf(update.content), update)
      case "tool_call":
      case "tool_call_update":
        return toolUpdate(update)
      case "usage_update":
        contextWindow = update.size ?? contextWindow
        return [{ type: "context", tokens: update.used, raw: update }]
      case "config_option_update":
        learnModel(update.configOptions)
        return []
    }
  }

  const permission = (message: AcpMessage, id: number | string): HarnessOutput[] => {
    const decoded = decodePermission(message.params)
    if (decoded._tag === "None") return []
    const call = callOf(decoded.value.toolCall)
    return [
      ...flush(),
      // An agent may ask before it reports the call as running.
      ...start(call),
      {
        type: "approval_request",
        requestId: `${requestPrefix}${keyOf(id)}`,
        toolCallId: call.toolCallId,
        name: call.name,
        input: call.input,
        raw: message,
      },
    ]
  }

  return {
    client: (message) => {
      if (message.method === "session/cancel" && prompts.size > 0) cancelSent = true
      if (message.method !== "session/prompt" || message.id == null) return []
      prompts.add(keyOf(message.id))
      return [{ type: "status", status: "running", raw: null }]
    },
    agent: (message) => {
      if (message.method === "session/update") return sessionUpdate(message.params)
      if (message.method === "session/request_permission" && message.id != null)
        return permission(message, message.id)
      if (message.method !== undefined || message.id == null) return []
      if (prompts.delete(keyOf(message.id))) return promptEnded(message)
      learnModel(configOptionsOf(message.result))
      return []
    },
  }
}

// Each JSON-RPC message of a recorded fixture line, with the side that wrote it.
export const decodeAcpLines = (text: string): HarnessOutput[] => {
  const decoder = acpDecoder()
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      const { from, message } = JSON.parse(line) as { from: AcpSide; message: AcpMessage }
      return decoder[from](message)
    })
}
