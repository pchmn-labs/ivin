import type { HarnessOutput, TaskKind, TaskOutcome } from "@ivin/contracts/transcript"
import * as Schema from "effect/Schema"
import { ConfigOption, configOptionsOf, currentValue } from "./config-options.ts"
import type { AcpTaskExtension, StartedTask, TaskNotice } from "./task-extension.ts"
import type { McpServer } from "../../../shared/harness-provider.ts"
import { asksForServerTool } from "./trusted-tool.ts"
import { elicitationForm } from "./elicitation.ts"
import { asksToCompact, compactionStepOf } from "./compaction.ts"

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
    cost: Schema.optional(
      Schema.NullOr(
        Schema.Struct({
          amount: Schema.Number,
          currency: Schema.String,
        }),
      ),
    ),
  }),
  Schema.Struct({
    sessionUpdate: Schema.Literal("config_option_update"),
    configOptions: Schema.Array(ConfigOption),
  }),
])
const decodeUpdate = Schema.decodeUnknownOption(
  Schema.Struct({
    sessionId: Schema.optional(Schema.String),
    update: Update,
  }),
)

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
}

interface Block {
  readonly kind: "assistant_text" | "thinking"
  readonly messageId: string | null
  text: string
}

interface TaskState {
  readonly toolCallId: string
  readonly kind: TaskKind
  readonly pid: number | null
  open: boolean
  // A subagent's own updates, decoded apart from the session's.
  child: AcpDecoder | null
  summary: string
}

export interface AcpDecoder {
  readonly client: (message: AcpMessage) => HarnessOutput[]
  readonly agent: (message: AcpMessage) => HarnessOutput[]
  // The text block still being written, as a stored event.
  readonly flush: () => HarnessOutput[]
  // True while a turn the agent started itself, with no prompt, runs.
  readonly ownTurn: () => boolean
  // Called once that turn's updates stopped: ends it, unless a call of it still runs.
  readonly endOwnTurn: () => HarnessOutput[]
  readonly runningCommands: () => ReadonlyArray<{ readonly taskId: string; readonly pid: number }>
  readonly commandEnded: (taskId: string, outcome: TaskOutcome) => HarnessOutput[]
  readonly taskKind: (taskId: string) => TaskKind | undefined
  // A notice about a task that came from outside ACP.
  readonly notice: (notice: TaskNotice) => HarnessOutput[]
  // How many tool calls it keeps the input and output of.
  readonly heldCalls: () => number
}

// What a subagent's updates add to the transcript, under the call that started it.
const CHILD_OUTPUTS = new Set(["tool_call", "tool_result", "assistant_text", "thinking"])
// The updates of a turn under way, unlike the options or the usage the agent sends between turns.
const OWN_TURN_STARTS = new Set(["agent_message_chunk", "agent_thought_chunk", "tool_call"])

const keyOf = (id: number | string) => String(id)

// Turns the messages of one agent process, in the order they were written, into harness outputs.
// `requestPrefix` makes the agent's request ids, which restart with each process, unique to this run.
export const acpDecoder = (
  requestPrefix = "",
  extension: AcpTaskExtension | null = null,
  // Their tools need no approval: the provider allows them, so no request is shown.
  trustedServers: readonly McpServer[] = [],
  thoughtsHeadSteps = false,
): AcpDecoder => {
  const prompts = new Set<string>()
  const calls = new Map<string, CallState>()
  // Only the id of an ended call is kept, so a late update for it is still recognised.
  const endedCalls = new Set<string>()
  // The calls the current turn started that have not ended.
  const turnCalls = new Set<string>()
  let ownTurn = false
  const tasks = new Map<string, TaskState>()
  // Each subagent session, and those it started in turn, to the task it belongs to.
  const taskOfSession = new Map<string, string>()
  let block: Block | null = null
  let model: string | null = null
  let contextWindow: number | null = null
  let contextTokens: number | null = null
  // The size before it; the agent's sizes while it runs still count the history it replaces.
  let compaction: { readonly auto: boolean; readonly beforeTokens: number | null } | null = null
  // OpenCode also ends a turn as cancelled when the user rejects a tool call.
  let cancelSent = false

  const headsStep = (kind: Block["kind"]) =>
    kind === "thinking" && thoughtsHeadSteps ? { headsStep: true } : {}

  const flush = (): HarnessOutput[] => {
    const done = block
    block = null
    if (done === null || done.text === "") return []
    return [{ type: done.kind, text: done.text, ...headsStep(done.kind), raw: null }]
  }

  const chunk = (kind: Block["kind"], messageId: string | null, text: string): HarnessOutput[] => {
    if (text === "") return []
    const out = block && (block.kind !== kind || block.messageId !== messageId) ? flush() : []
    block ??= { kind, messageId, text: "" }
    block.text += text
    return [...out, { type: "delta", kind, text, ...headsStep(kind) }]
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
    turnCalls.add(call.toolCallId)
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

  const reportedApart = (toolCallId: string) => extension?.reportedApart?.(toolCallId) === true

  const toolUpdate = (update: ToolCall): HarnessOutput[] => {
    const out = flush()
    if (endedCalls.has(update.toolCallId)) return out
    if (reportedApart(update.toolCallId)) {
      if (update.status === "completed" || update.status === "failed")
        turnCalls.delete(update.toolCallId)
      return out
    }
    const call = callOf(update)
    const { status } = update
    if (status === "in_progress" || status === "completed" || status === "failed")
      out.push(...start(call))
    if (status === "completed" || status === "failed") {
      calls.delete(call.toolCallId)
      endedCalls.add(call.toolCallId)
      turnCalls.delete(call.toolCallId)
      out.push({
        type: "tool_result",
        toolCallId: call.toolCallId,
        output: outputOf(call.output),
        isError: status === "failed",
        raw: update,
      })
      const started = status === "completed" ? extension?.started(finished(call)) : null
      if (started) out.push(...taskStarted(call.toolCallId, call.raw, started))
    }
    return out
  }

  const finished = (call: CallState) => ({
    name: call.name,
    input: call.input,
    rawOutput: call.output.rawOutput,
    output: outputOf(call.output),
  })

  const taskStarted = (toolCallId: string, raw: unknown, task: StartedTask): HarnessOutput[] => {
    // A subagent the agent sends more work keeps its session, so its task starts again.
    if (tasks.get(task.taskId)?.open) return []
    tasks.set(task.taskId, {
      toolCallId,
      kind: task.kind,
      pid: task.pid,
      open: true,
      child: task.kind === "agent" ? acpDecoder(requestPrefix, null, [], thoughtsHeadSteps) : null,
      summary: "",
    })
    if (task.kind === "agent") taskOfSession.set(task.taskId, task.taskId)
    return [
      {
        type: "task_started",
        taskId: task.taskId,
        toolCallId,
        kind: task.kind,
        description: task.description,
        ...(task.prompt === undefined ? {} : { prompt: task.prompt }),
        raw,
      },
      ...(task.outputFile === null
        ? []
        : [{ type: "task_output_file", taskId: task.taskId, path: task.outputFile } as const]),
    ]
  }

  const underTask = (task: TaskState, outputs: HarnessOutput[]): HarnessOutput[] =>
    outputs.flatMap((output) => {
      if (!CHILD_OUTPUTS.has(output.type)) return []
      if (output.type === "assistant_text") task.summary = output.text
      return [{ ...output, parentToolCallId: task.toolCallId } as HarnessOutput]
    })

  // The call ends with what the agent told the model, and its command runs on as a task.
  const commandStarted = (
    notice: Extract<TaskNotice, { type: "command_started" }>,
    raw: unknown,
  ): HarnessOutput[] => {
    if (tasks.has(notice.taskId)) return []
    // The newest: an older call with the same command line may have been left open.
    const call = [...calls.values()].findLast(
      (open) =>
        !reportedApart(open.toolCallId) && extension?.commandOf?.(open.input) === notice.command,
    )
    if (call === undefined) return []
    const out = start(call)
    calls.delete(call.toolCallId)
    endedCalls.add(call.toolCallId)
    turnCalls.delete(call.toolCallId)
    return [
      ...out,
      {
        type: "tool_result",
        toolCallId: call.toolCallId,
        output: notice.output,
        isError: false,
        raw,
      },
      ...taskStarted(call.toolCallId, raw, {
        taskId: notice.taskId,
        kind: "command",
        description: notice.command,
        outputFile: notice.outputFile,
        pid: null,
      }),
    ]
  }

  const commandEnded = (
    taskId: string,
    outcome: TaskOutcome,
    summary: string,
    output: string | null,
    raw: unknown,
  ): HarnessOutput[] => {
    const task = tasks.get(taskId)
    if (task === undefined || !task.open) return []
    task.open = false
    return [{ type: "task_ended", taskId, outcome, summary, output, raw }]
  }

  const taskNotice = (notice: TaskNotice, raw: unknown): HarnessOutput[] => {
    if (notice.type === "command_started") return commandStarted(notice, raw)
    if (notice.type === "compacted") {
      // A `/compact` the user sent ends with its turn.
      if (compaction !== null) return []
      compaction = { auto: true, beforeTokens: notice.beforeTokens }
      return compactionEnded("completed", null, raw)
    }
    if (notice.type === "ended" && tasks.get(notice.session)?.kind === "command")
      return commandEnded(
        notice.session,
        notice.outcome,
        notice.error ?? notice.summary ?? "",
        notice.output ?? null,
        raw,
      )
    // A call of an earlier run of the agent started no task in this one.
    if (notice.type === "started")
      return endedCalls.has(notice.toolCallId) || calls.has(notice.toolCallId)
        ? taskStarted(notice.toolCallId, raw, {
            taskId: notice.session,
            kind: "agent",
            description: notice.description,
            ...(notice.prompt === undefined ? {} : { prompt: notice.prompt }),
            outputFile: null,
            pid: null,
          })
        : []
    const taskId = taskOfSession.get(notice.session) ?? taskOfSession.get(notice.parent)
    const task = taskId === undefined ? undefined : tasks.get(taskId)
    if (taskId === undefined || task === undefined || !task.open || task.child === null) return []
    taskOfSession.set(notice.session, taskId)
    if (notice.type === "update")
      return underTask(
        task,
        task.child.agent({ method: "session/update", params: { update: notice.update } }),
      )
    // A subagent the task's subagent started ends inside it.
    if (notice.session !== taskId) return []
    task.open = false
    const flushed = underTask(task, task.child.flush())
    const summary = notice.error ?? notice.summary ?? task.summary
    task.child = null
    task.summary = ""
    for (const [session, owner] of taskOfSession)
      if (owner === taskId) taskOfSession.delete(session)
    return [
      ...flushed,
      { type: "task_ended", taskId, outcome: notice.outcome, summary, output: null, raw },
    ]
  }

  const learnModel = (options: readonly ConfigOption[] | null) => {
    if (options !== null) model = currentValue(options, "model") ?? model
  }

  const compactionStarted = (auto: boolean): HarnessOutput[] => {
    if (compaction !== null) return []
    compaction = { auto, beforeTokens: contextTokens }
    return [{ type: "compaction_started", raw: null }]
  }

  const compactionEnded = (
    outcome: "completed" | "failed",
    reason: string | null,
    raw: unknown,
    beforeTokens = compaction?.beforeTokens ?? null,
  ): HarnessOutput[] => {
    if (compaction === null) return []
    const { auto } = compaction
    compaction = null
    return [
      { type: "compaction_ended", outcome, auto, beforeTokens, afterTokens: null, reason, raw },
    ]
  }

  const promptEnded = (message: AcpMessage): HarnessOutput[] => {
    const out = flush()
    // Why the turn failed, which also fails a compaction it ran.
    let failure: string | null = null
    if (message.error !== undefined) {
      const error = decodeError(message.error)
      failure = error._tag === "Some" ? error.value.message : "The agent failed the turn."
      out.push({ type: "error", message: failure, raw: message })
    }
    let requestTokens: number | null = null
    const result = decodePromptResult(message.result)
    if (result._tag === "Some") {
      const { stopReason, usage } = result.value
      if (stopReason === "cancelled" && cancelSent) out.push({ type: "interruption", raw: message })
      if (stopReason === "cancelled") failure ??= "Interrupted"
      const stopError = STOP_ERRORS[stopReason]
      if (stopError !== undefined) {
        out.push({ type: "error", message: stopError, raw: message })
        failure ??= stopError
      }
      if (usage) {
        requestTokens =
          usage.inputTokens + (usage.cachedReadTokens ?? 0) + (usage.cachedWriteTokens ?? 0)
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
    // Antigravity reports no end of a `/compact`, whose turn's one request reads the whole history.
    if (compaction !== null && !compaction.auto)
      out.push(
        ...compactionEnded(
          failure === null ? "completed" : "failed",
          failure,
          message,
          requestTokens ?? compaction.beforeTokens,
        ),
      )
    else out.push(...compactionEnded("failed", failure, message))
    out.push({ type: "status", status: "idle", raw: message })
    cancelSent = false
    // A call left open when its turn ended will not end.
    turnCalls.clear()
    return out
  }

  const sessionUpdate = (params: unknown): HarnessOutput[] => {
    // Token deltas skip the Schema decoding; a malformed one still goes the full way.
    const fast = field(params, "update")
    const kind = field(fast, "sessionUpdate")
    if (kind === "agent_message_chunk" || kind === "agent_thought_chunk") {
      const messageId = field(fast, "messageId")
      const sessionId = field(params, "sessionId")
      if (
        (messageId == null || typeof messageId === "string") &&
        (sessionId === undefined || typeof sessionId === "string")
      )
        return chunk(
          kind === "agent_message_chunk" ? "assistant_text" : "thinking",
          messageId ?? null,
          textOf(field(fast, "content")),
        )
    }
    const step = compactionStepOf(params)
    if (step !== null)
      return step.type === "started"
        ? [...flush(), ...compactionStarted(step.auto)]
        : compactionEnded(step.outcome, step.reason, params)
    const decoded = decodeUpdate(params)
    if (decoded._tag === "None") return []
    const { update } = decoded.value
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        return chunk("assistant_text", update.messageId ?? null, textOf(update.content))
      case "agent_thought_chunk":
        return chunk("thinking", update.messageId ?? null, textOf(update.content))
      case "tool_call":
      case "tool_call_update":
        return toolUpdate(update)
      case "usage_update": {
        contextWindow = update.size ?? contextWindow
        if (compaction !== null) return []
        contextTokens = update.used
        const costUsd = update.cost?.currency === "USD" ? update.cost.amount : undefined
        const costSessionId = decoded.value.sessionId
        return [
          {
            type: "context",
            tokens: update.used,
            ...(costUsd === undefined
              ? {}
              : { costUsd, ...(costSessionId === undefined ? {} : { costSessionId }) }),
            raw: update,
          },
        ]
      }
      case "config_option_update":
        learnModel(update.configOptions)
        return []
    }
  }

  const permission = (message: AcpMessage, id: number | string): HarnessOutput[] => {
    const decoded = decodePermission(message.params)
    if (decoded._tag === "None" || asksForServerTool(message.params, trustedServers)) return []
    const { toolCall } = decoded.value
    const apart = reportedApart(toolCall.toolCallId)
    // A call waiting for its approval keeps the agent's own turn open, or its end would drop the request.
    if (apart) turnCalls.add(toolCall.toolCallId)
    const call = endedCalls.has(toolCall.toolCallId) || apart ? null : callOf(toolCall)
    return [
      ...flush(),
      // An agent may ask before it reports the call as running.
      ...(call === null ? [] : start(call)),
      {
        type: "approval_request",
        requestId: `${requestPrefix}${keyOf(id)}`,
        toolCallId: toolCall.toolCallId,
        name: call?.name ?? toolCall.name ?? toolCall.title ?? "tool",
        input: call?.input ?? toolCall.rawInput ?? {},
        raw: message,
      },
    ]
  }

  const question = (message: AcpMessage, id: number | string): HarnessOutput[] => {
    const form = elicitationForm(message.params)
    if (form === null) return []
    const call =
      form.toolCallId === null || endedCalls.has(form.toolCallId)
        ? undefined
        : calls.get(form.toolCallId)
    return [
      ...flush(),
      ...(call === undefined ? [] : start(call)),
      {
        type: "question_request",
        requestId: `${requestPrefix}${keyOf(id)}`,
        toolCallId: form.toolCallId,
        questions: form.questions,
        raw: message,
      },
    ]
  }

  return {
    client: (message) => {
      if (message.method === "session/cancel" && prompts.size > 0) cancelSent = true
      if (message.method !== "session/prompt" || message.id == null) return []
      prompts.add(keyOf(message.id))
      // A prompt sent while the agent's own turn runs joins it, and ends with its answer.
      ownTurn = false
      return [
        { type: "status", status: "running", raw: null },
        ...(asksToCompact(message.params) ? compactionStarted(false) : []),
      ]
    },
    agent: (message) => {
      if (message.method === "session/update") {
        const outputs = sessionUpdate(message.params)
        const kind = field(field(message.params, "update"), "sessionUpdate")
        if (prompts.size > 0 || ownTurn || !OWN_TURN_STARTS.has(kind as string)) return outputs
        // The agent woke up on its own, such as to report a task that ended.
        ownTurn = true
        return [{ type: "status", status: "running", raw: null }, ...outputs]
      }
      const notice =
        message.method === undefined ? null : extension?.notice(message.method, message.params)
      if (notice) return taskNotice(notice, message.params)
      if (message.method === "session/request_permission" && message.id != null)
        return permission(message, message.id)
      if (message.method === "elicitation/create" && message.id != null)
        return question(message, message.id)
      if (message.method !== undefined || message.id == null) return []
      if (prompts.delete(keyOf(message.id))) return promptEnded(message)
      learnModel(configOptionsOf(message.result))
      return []
    },
    flush,
    ownTurn: () => ownTurn,
    endOwnTurn: () => {
      if (!ownTurn || turnCalls.size > 0) return []
      ownTurn = false
      return [...flush(), { type: "status", status: "idle", raw: null }]
    },
    runningCommands: () =>
      [...tasks.entries()].flatMap(([taskId, task]) =>
        task.open && task.pid !== null ? [{ taskId, pid: task.pid }] : [],
      ),
    commandEnded: (taskId, outcome) => commandEnded(taskId, outcome, "", null, null),
    taskKind: (taskId) => tasks.get(taskId)?.kind,
    notice: (notice) => taskNotice(notice, notice),
    heldCalls: () => calls.size,
  }
}

// Each JSON-RPC message of a recorded fixture line, with the side that wrote it, then the quiet after the last.
export const decodeAcpLines = (
  text: string,
  extension: AcpTaskExtension | null = null,
  thoughtsHeadSteps = false,
): HarnessOutput[] => {
  const decoder = acpDecoder("", extension, [], thoughtsHeadSteps)
  const outputs = text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      const { from, message } = JSON.parse(line) as { from: AcpSide; message: AcpMessage }
      return decoder[from](message)
    })
  return [...outputs, ...decoder.endOwnTurn()]
}
