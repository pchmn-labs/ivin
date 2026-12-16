import * as Schema from "effect/Schema"
import type { AcpTaskExtension, TaskNotice } from "../../acp/rules/task-extension.ts"

const CHILD_UPDATE = "opencode/session/child_update"
const OUTPUT_FILE = /Output is streaming to: (\S+)/

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined)

const ChildUpdate = Schema.Struct({
  childSessionId: Schema.String,
  parentSessionId: Schema.String,
  type: Schema.String,
  status: Schema.optional(Schema.String),
  update: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Struct({ message: Schema.String })),
})
const decodeChildUpdate = Schema.decodeUnknownOption(ChildUpdate)

const OUTCOMES = { completed: "completed", failed: "failed", interrupted: "stopped" } as const

export const openCodeTasks: AcpTaskExtension = {
  clientMeta: { "opencode/child-session-updates": true },
  started: ({ name, input, rawOutput, output }) => {
    const metadata = field(rawOutput, "metadata")
    if (field(metadata, "status") !== "running") return null
    const shellID = text(field(metadata, "shellID"))
    if (shellID !== undefined) {
      const pid = field(metadata, "pid")
      return {
        taskId: shellID,
        kind: "command",
        description: text(field(input, "command")) ?? name,
        outputFile: OUTPUT_FILE.exec(output)?.[1] ?? null,
        pid: typeof pid === "number" ? pid : null,
      }
    }
    const sessionID = text(field(metadata, "sessionID"))
    if (sessionID === undefined) return null
    const prompt = text(field(input, "prompt"))
    return {
      taskId: sessionID,
      kind: "agent",
      description: text(field(input, "description")) ?? name,
      ...(prompt === undefined ? {} : { prompt }),
      outputFile: null,
      pid: null,
    }
  },
  notice: (method, params): TaskNotice | null => {
    if (method !== CHILD_UPDATE) return null
    const decoded = decodeChildUpdate(params)
    if (decoded._tag === "None") return null
    const { childSessionId: session, parentSessionId: parent, type, status } = decoded.value
    if (type === "update") return { type, session, parent, update: decoded.value.update }
    if (
      type !== "status" ||
      !(status === "completed" || status === "failed" || status === "interrupted")
    )
      return null
    return {
      type: "ended",
      session,
      parent,
      outcome: OUTCOMES[status],
      error: decoded.value.error?.message ?? null,
    }
  },
}
