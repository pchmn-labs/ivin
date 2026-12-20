import {
  DECLINED_ELICITATION,
  elicitationAnswer,
  elicitationForm,
} from "../../packages/harness/src/modules/acp/rules/elicitation.ts"

export type Action = { type: "send"; text: string } | { type: "interrupt" }
// A wait names a delay, or the `sessionUpdate` of an update to see after the previous step.
export type Wait = { ms: number } | { update: string }
export type Step = { wait: Wait | null; action: Action }

export type Recording = {
  name: string
  steps: Step[]
  // A wait after the last step: what the agent writes once every turn has ended.
  after: Wait | null
  allow: string[]
  model: string | null
  effort: string | null
  permissionMode: string
  timeoutMs: number
}

export const USAGE = `pnpm record:opencode <fixture-name> [steps and options]

Runs \`opencode acp\` as the harness does, in a new temporary folder holding a note.txt,
and writes every JSON-RPC message, with the side that wrote it, to
packages/harness/src/modules/opencode/rules/fixtures/<fixture-name>.jsonl.
The run ends when every message sent has its answer. A question the agent asks
is answered with the first option of each question.

Steps, sent in order:
  --send <text>          a user message, as one prompt
  --interrupt            a session/cancel
  --wait <trigger>       before the next step: <n>ms, or the sessionUpdate of an update
                         to see after the previous step (tool_call, agent_message_chunk…);
                         after the last step, before the run ends

Options:
  --allow <tool>         allow the tool when OpenCode asks (repeatable); every other ask is rejected
  --model <model>        provider/model; default: OpenCode's own
  --effort <effort>      default: the model's own
  --permission-mode <m>  manual (default), build or plan
  --timeout <seconds>    default: 120`

const VALUE_OPTIONS = new Set([
  "--send",
  "--wait",
  "--allow",
  "--model",
  "--effort",
  "--permission-mode",
  "--timeout",
])

const FIXTURE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/

const wait = (value: string): Wait => {
  const delay = /^(\d+)ms$/.exec(value)
  return delay ? { ms: Number(delay[1]) } : { update: value }
}

export const parseRecording = (argv: readonly string[]): Recording | string => {
  const [name, ...rest] = argv
  if (name === undefined || !FIXTURE_NAME.test(name))
    return `The first argument is the fixture name, in kebab-case.\n\n${USAGE}`
  const recording: Recording = {
    name,
    steps: [],
    after: null,
    allow: [],
    model: null,
    effort: null,
    permissionMode: "manual",
    timeoutMs: 120_000,
  }
  let pendingWait: Wait | null = null
  const step = (action: Action) => {
    recording.steps.push({ wait: pendingWait, action })
    pendingWait = null
  }
  for (let index = 0; index < rest.length; index++) {
    const option = rest[index]!
    if (option === "--interrupt") {
      step({ type: "interrupt" })
      continue
    }
    const value = rest[++index]
    if (!VALUE_OPTIONS.has(option)) return `Unknown option: ${option}\n\n${USAGE}`
    if (value === undefined) return `${option} needs a value.`
    switch (option) {
      case "--send":
        step({ type: "send", text: value })
        break
      case "--wait":
        pendingWait = wait(value)
        break
      case "--allow":
        recording.allow.push(value)
        break
      case "--model":
        recording.model = value
        break
      case "--effort":
        recording.effort = value
        break
      case "--permission-mode":
        recording.permissionMode = value
        break
      case "--timeout": {
        const seconds = Number(value)
        if (!Number.isInteger(seconds) || seconds <= 0) return `${option} takes a positive integer`
        recording.timeoutMs = seconds * 1000
        break
      }
    }
  }
  recording.after = pendingWait
  if (!recording.steps.some((step) => step.action.type === "send"))
    return `A recording sends at least one message.\n\n${USAGE}`
  return recording
}

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined

export const updateKind = (message: unknown): unknown =>
  field(field(field(message, "params"), "update"), "sessionUpdate")

// The model list names every provider the user signed in to; a fixture keeps the current model only.
const trimOptions = (value: unknown): unknown => {
  if (field(value, "category") !== "model") return value
  const current = field(value, "currentValue")
  const options = field(value, "options")
  return {
    ...(value as Record<string, unknown>),
    options: Array.isArray(options)
      ? options.filter((option) => field(option, "value") === current)
      : options,
  }
}

// The recording folder: under the macOS temp folder, its path names the user.
export const RECORDED_FOLDER = "/tmp/ivin-record"

export type Redaction = { readonly home: string; readonly folders: readonly string[] }

const redactText = (text: string, { home, folders }: Redaction) =>
  folders
    .reduce((redacted, folder) => redacted.replaceAll(folder, RECORDED_FOLDER), text)
    .replaceAll(home, "~")

const redactValue = (value: unknown, redaction: Redaction): unknown => {
  if (typeof value === "string") return redactText(value, redaction)
  if (Array.isArray(value)) return value.map((item) => redactValue(item, redaction))
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === "configOptions" && Array.isArray(item)
        ? item.map((option) => redactValue(trimOptions(option), redaction))
        : redactValue(item, redaction),
    ]),
  )
}

// Fixtures are public: null drops a message that lists the user's own commands.
export const redactMessage = (message: unknown, redaction: Redaction): unknown =>
  updateKind(message) === "available_commands_update" ? null : redactValue(message, redaction)

// The answer to an elicitation/create: each question's first option, or its own words when it offers none.
export const firstOptions = (params: unknown) => {
  const form = elicitationForm(params)
  if (form === null) return DECLINED_ELICITATION
  return elicitationAnswer(
    form,
    form.questions.map((question) => ({
      question: question.question,
      choices: [question.options[0]?.label ?? "recorded"],
    })),
  )
}
