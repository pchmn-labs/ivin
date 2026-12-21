import type { AcpTaskExtension, TaskNotice } from "../../acp/rules/task-extension.ts"

// Antigravity also reports a subagent's calls in the parent session, each id prefixed with the subagent's conversation.
const SUBAGENT_CALL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:/

// The subagent's steps come from the transcript it writes on disk, which `watchSubagents` reads.
export const agyTasks: AcpTaskExtension = {
  clientMeta: {},
  started: () => null,
  notice: () => null,
  reportedApart: (toolCallId) => SUBAGENT_CALL.test(toolCallId),
  commandOf: (input) => {
    const command = record(input)["CommandLine"]
    return typeof command === "string" ? command : null
  },
  closeEndsSilently: true,
}

const RESULT_HEADER = /^(?:Created At: [^\n]*\n)?(?:Completed At: [^\n]*\n)?/

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined)

// Antigravity writes each argument's value as JSON text.
const argumentsOf = (args: unknown) =>
  Object.fromEntries(
    Object.entries(record(args)).map(([key, value]) => {
      if (typeof value !== "string") return [key, value]
      try {
        return [key, JSON.parse(value) as unknown]
      } catch {
        return [key, value]
      }
    }),
  )

export interface SubagentRun {
  // The calls of the last response, waiting for their results in order.
  readonly waiting: readonly string[]
  // What the subagent last sent its parent.
  readonly result: string | null
  readonly ended: boolean
}

export const NEW_RUN: SubagentRun = { waiting: [], result: null, ended: false }

const update = (session: string, body: Record<string, unknown>): TaskNotice => ({
  type: "update",
  session,
  parent: session,
  update: body,
})

// The notices a subagent's new transcript lines make, in order; a response that calls no tool ends the run.
export const readSteps = (
  session: string,
  run: SubagentRun,
  lines: readonly string[],
): { readonly run: SubagentRun; readonly notices: TaskNotice[] } => {
  const notices: TaskNotice[] = []
  let { waiting, result, ended } = run
  for (const line of lines) {
    if (ended) break
    let step: Record<string, unknown>
    try {
      step = record(JSON.parse(line))
    } catch {
      continue
    }
    const index = String(step["step_index"])
    // A model call that failed is retried, so it neither answers nor ends the run.
    if (step["type"] === "PLANNER_RESPONSE" && step["status"] === "DONE") {
      const thinking = text(step["thinking"])
      if (thinking)
        notices.push(
          update(session, {
            sessionUpdate: "agent_thought_chunk",
            messageId: `${index}:thinking`,
            content: { type: "text", text: thinking },
          }),
        )
      const content = text(step["content"])
      if (content)
        notices.push(
          update(session, {
            sessionUpdate: "agent_message_chunk",
            messageId: index,
            content: { type: "text", text: content },
          }),
        )
      const calls = Array.isArray(step["tool_calls"]) ? step["tool_calls"].map(record) : []
      waiting = calls.map((call, at) => `${session}:${index}:${at}`)
      calls.forEach((call, at) => {
        const input = argumentsOf(call["args"])
        if (call["name"] === "send_message") result = text(input["Message"]) ?? result
        notices.push(
          update(session, {
            sessionUpdate: "tool_call",
            toolCallId: waiting[at],
            name: text(call["name"]) ?? "tool",
            status: "in_progress",
            rawInput: input,
          }),
        )
      })
      if (calls.length === 0) {
        ended = true
        notices.push({
          type: "ended",
          session,
          parent: session,
          outcome: "completed",
          error: null,
          ...(result === null ? {} : { summary: result }),
        })
      }
    } else if (step["type"] === "GENERIC" && waiting.length > 0) {
      const [toolCallId, ...rest] = waiting
      waiting = rest
      notices.push(
        update(session, {
          sessionUpdate: "tool_call_update",
          toolCallId,
          status: step["status"] === "DONE" ? "completed" : "failed",
          content: [
            {
              type: "content",
              content: {
                type: "text",
                text: (text(step["content"]) ?? "").replace(RESULT_HEADER, ""),
              },
            },
          ],
        }),
      )
    }
  }
  return { run: { waiting, result, ended }, notices }
}
