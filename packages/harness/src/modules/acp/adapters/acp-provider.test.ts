import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { spawn } from "node:child_process"
import { dirname, join } from "node:path"
import type { HarnessOutput, QuestionAnswer } from "@ivin/contracts/transcript"
import { Effect, Stream } from "effect"
import { expect, test } from "vitest"
import {
  HarnessProvider,
  type HarnessRun,
  type StartInput,
} from "../../../shared/harness-provider.ts"
import { agentModes, plainModelName } from "../rules/config-options.ts"
import { decodeAcpLines } from "../rules/decode-acp.ts"
import { type AcpAgent, layerAcp } from "./acp-provider.ts"

// Answers by the prompt's text: "hello" replies, "refuse" fails the prompt, "wait" runs until cancelled, "ask" asks to run a command, "who" names the session.
// "question" asks a form elicitation shaped as OpenCode's, then replies with the answer it got.
// "background" leaves a short command running, "background long" a long one, and reports their end in a turn of its own.
// "subagent" starts one with call t3 and ends its turn a little later; closing a session answers and reports nothing.
// "daemon" leaves call t4 running, as Antigravity leaves a command it moved to the background, and ends its turn a little later.
// Session "elsewhere-1" started in /tmp: it resumes nowhere else, and loads there with its history.
// "elsewhere-2" is listed in /usr, where it fails to load; "elsewhere-3" is listed nowhere; "elsewhere-4" in a deleted folder.
const FAKE_AGENT = `
require("node:fs").appendFileSync(require("node:path").join(__dirname, "spawns"), "x")
const readline = require("node:readline")
const { spawn } = require("node:child_process")
const write = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\\n")
const config = { model: "m/a", effort: "default", mode: "ask" }
const configOptions = () => [
  { id: "model", name: "Model", category: "model", type: "select", currentValue: config.model,
    options: [{ value: "m/a", name: "A" }, { value: "m/b", name: "B" }] },
  { id: "effort", name: "Effort", category: "thought_level", type: "select", currentValue: config.effort,
    options: [{ value: "low", name: "Low" }, { value: "medium", name: "Medium" }, { value: "default", name: "Default" }] },
  { id: "mode", name: "Mode", category: "mode", type: "select", currentValue: config.mode,
    options: [{ value: "ask", name: "Ask" }, { value: "build", name: "Build" }] },
]
let session = null
let running = null
const update = (update) => write({ method: "session/update", params: { sessionId: session, update } })
const say = (text) => update({ sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text } })
const end = (id, stopReason) => {
  running = null
  write({ id, result: { stopReason, usage: { inputTokens: 1, outputTokens: 2 } } })
}
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const message = JSON.parse(line)
  const { id, method, params } = message
  if (method === "initialize")
    return write({ id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: true }, sessionCapabilities: { resume: {}, list: {}, close: {} } } } })
  if (method === "session/new") {
    session = "fake-1"
    return write({ id, result: { sessionId: session, configOptions: configOptions() } })
  }
  if (method === "session/list")
    return write({ id, result: { sessions: [{ sessionId: "elsewhere-1", cwd: "/tmp" }, { sessionId: "elsewhere-2", cwd: "/usr" }, { sessionId: "elsewhere-4", cwd: "/no-such-folder" }] } })
  if (method === "session/load" && params.cwd === "/usr")
    return write({ id, error: { code: -32603, message: "storage is locked" } })
  if (method === "session/load" && params.sessionId === "elsewhere-1" && params.cwd === "/tmp") {
    session = "elsewhere-1"
    update({ sessionUpdate: "user_message_chunk", content: { type: "text", text: "remember kumquat" } })
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "OK" } })
    return write({ id, result: { configOptions: configOptions() } })
  }
  if (method === "session/resume" && params.sessionId.startsWith("elsewhere-"))
    return write({ id, error: { code: -32602, message: "session does not belong to cwd" } })
  if (method === "session/resume") {
    session = params.sessionId
    return write({ id, result: { configOptions: configOptions() } })
  }
  if (method === "session/set_config_option") {
    config[params.configId] = params.value
    return write({ id, result: { configOptions: configOptions() } })
  }
  if (method === "session/cancel") return running && end(running, "cancelled")
  if (method === "session/close") return write({ id, result: {} })
  if (method === "session/prompt") {
    const text = params.prompt.map((block) => block.text ?? "").join(" ")
    if (text.endsWith("refuse")) return write({ id, error: { code: -32603, message: "refused" } })
    if (text === "wait") { running = id; return say("waiting") }
    if (text === "slow") {
      running = id
      return setTimeout(() => { if (running === id) { say("slow done"); end(id, "end_turn") } }, 300)
    }
    if (text === "ask") {
      running = id
      update({ sessionUpdate: "tool_call", toolCallId: "t1", title: "rm", kind: "execute", status: "pending", rawInput: { command: "rm x" } })
      return write({ id: 7, method: "session/request_permission", params: { sessionId: session, toolCall: { toolCallId: "t1" },
        options: [{ optionId: "yes", kind: "allow_once", name: "Allow" }, { optionId: "no", kind: "reject_once", name: "Reject" }] } })
    }
    if (text === "question") {
      running = id
      return write({ id: 8, method: "elicitation/create", params: { sessionId: session, mode: "form", message: "Questions",
        requestedSchema: { type: "object", required: [], properties: {
          q0: { type: "string", title: "Colour", description: "Which colour?", oneOf: [{ const: "Red", title: "Red" }, { const: "Blue", title: "Blue" }] },
          q0_custom: { type: "string", title: "Colour (other)", description: "Type your own answer" },
          q1: { type: "array", title: "Fruits", description: "Which fruits?", items: { anyOf: [{ const: "Apple", title: "Apple" }, { const: "Pear", title: "Pear" }] } },
          q1_custom: { type: "string", title: "Fruits (other)", description: "Add your own answer" },
        } } } })
    }
    if (text.startsWith("background")) {
      const child = spawn("sleep", [text === "background" ? "0.3" : "30"], { detached: true, stdio: "ignore" })
      update({ sessionUpdate: "tool_call", toolCallId: "t2", title: "sleep", kind: "execute", status: "pending", rawInput: { command: "sleep" } })
      update({ sessionUpdate: "tool_call_update", toolCallId: "t2", status: "completed", content: [],
        rawOutput: { metadata: { status: "running", shellID: "sh_1", pid: child.pid } } })
      child.on("exit", () => say("done"))
      return end(id, "end_turn")
    }
    if (text === "daemon") {
      update({ sessionUpdate: "tool_call", toolCallId: "t4", title: "sleep 30", kind: "execute", status: "in_progress", rawInput: { CommandLine: "sleep 30" } })
      return setTimeout(() => end(id, "end_turn"), 400)
    }
    if (text === "subagent") {
      update({ sessionUpdate: "tool_call", toolCallId: "t3", title: "invoke_subagent", status: "in_progress", rawInput: {} })
      update({ sessionUpdate: "tool_call_update", toolCallId: "t3", status: "completed", content: [] })
      return setTimeout(() => end(id, "end_turn"), 400)
    }
    if (text === "who") say("session " + session + " model " + config.model + " effort " + config.effort + " mode " + config.mode + " env " + process.env.IVIN_SESSION_ID)
    else say("you said " + text)
    return end(id, "end_turn")
  }
  if (id === 8 && running !== null) {
    say(JSON.stringify(message.result))
    return end(running, "end_turn")
  }
  if (id === 7 && running !== null) {
    const allowed = message.result.outcome.optionId === "yes"
    update({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: allowed ? "completed" : "failed",
      content: [{ type: "content", content: { type: "text", text: allowed ? "removed" : "declined" } }] })
    return end(running, "end_turn")
  }
})
`

const fakeAgent = (overrides: Partial<AcpAgent> = {}): AcpAgent => {
  const dir = mkdtempSync(join(tmpdir(), "ivin-fake-acp-"))
  const script = join(dir, "agent.cjs")
  writeFileSync(script, FAKE_AGENT)
  return {
    id: "opencode",
    name: "Fake agent",
    command: process.execPath,
    args: [script],
    install: "",
    updates: () => ({
      installedVersion: Effect.succeed("1.0.0"),
      latestVersion: Effect.succeed,
      update: Effect.void,
    }),
    skillsFolder: null,
    skillFolders: () => ({ project: [], home: [] }),
    completeText: null,
    permissionModes: agentModes,
    modelName: plainModelName,
    toolKinds: {},
    todoChange: () => null,
    tasks: {
      clientMeta: {},
      started: ({ rawOutput }) => {
        const metadata = (rawOutput as { metadata?: { shellID: string; pid: number } } | undefined)
          ?.metadata
        if (metadata === undefined) return null
        const { shellID, pid } = metadata
        return { taskId: shellID, kind: "command", description: "sleep", outputFile: null, pid }
      },
      notice: () => null,
    },
    thoughtsHeadSteps: false,
    refusesOtherFolder: (error) => error.code === -32602,
    providerFiles: async () => [],
    ...overrides,
  }
}

const input = (overrides: Partial<StartInput> = {}): StartInput => ({
  sessionId: "s1",
  cwd: mkdtempSync(join(tmpdir(), "ivin-acp-")),
  extraDirectories: [],
  options: { model: "m/a", effort: "", permissionMode: "ask" },
  providerSessionId: null,
  ...overrides,
})

const idle = (o: HarnessOutput) => o.type === "status" && o.status === "idle"

// Runs `use` on a started run, then collects its events up to the `turns`-th idle.
const runTurns = (
  turns: number,
  use: (run: HarnessRun) => Effect.Effect<void, unknown>,
  react: (run: HarnessRun, output: HarnessOutput) => Effect.Effect<void, unknown> = () =>
    Effect.void,
  overrides: Partial<StartInput> = {},
  agent: Partial<AcpAgent> = {},
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const run = yield* (yield* HarnessProvider).start(input(overrides))
      yield* use(run)
      const seen: HarnessOutput[] = []
      let idles = 0
      yield* Stream.runForEach(
        Stream.takeUntil(run.events, (o) => idle(o) && ++idles === turns),
        (output) =>
          Effect.suspend(() => {
            seen.push(output)
            return react(run, output)
          }),
      )
      return seen
    }).pipe(
      Effect.provide(
        layerAcp(fakeAgent(agent), {
          killGrace: "200 millis",
          ownTurnQuietMs: 200,
          commandPollMs: 50,
        }),
      ),
      Effect.scoped,
    ),
  )

const message = (text: string, id = text) => ({ id, text, images: [] })
const texts = (outputs: HarnessOutput[]) =>
  outputs.flatMap((o) => (o.type === "assistant_text" ? [o.text] : []))

test("a message is answered with streamed text, usage and idle, in a new session", async () => {
  const outputs = await runTurns(1, (run) => run.send(message("hello")))

  expect(outputs[0]).toEqual({ type: "provider_session", providerSessionId: "fake-1" })
  expect(outputs.map((o) => o.type)).toEqual([
    "provider_session",
    "message_read",
    "status",
    "delta",
    "assistant_text",
    "usage",
    "status",
  ])
  expect(texts(outputs)).toEqual(["you said hello"])
})

test("the recorded lines decode to the run's own events, as a fixture does", async () => {
  const lines: string[] = []
  const outputs = await runTurns(1, (run) => run.send(message("hello")), undefined, {
    record: (line) => lines.push(line),
  })

  // The run adds what only it knows: the conversation's id and which message the agent read.
  const ownOutputs = new Set(["delta", "provider_session", "message_read"])
  const decoded = decodeAcpLines(lines.join("\n")).filter((o) => !ownOutputs.has(o.type))
  expect(decoded).toEqual(outputs.filter((o) => !ownOutputs.has(o.type)))
})

test("a run resumes the stored conversation with the session's run options and environment", async () => {
  const outputs = await runTurns(1, (run) => run.send(message("who")), undefined, {
    providerSessionId: "stored-7",
    options: { model: "m/b", effort: "", permissionMode: "build" },
  })

  expect(outputs[0]).toEqual({ type: "provider_session", providerSessionId: "stored-7" })
  expect(texts(outputs)).toEqual(["session stored-7 model m/b effort default mode build env s1"])
})

test("a run sets the effort the agent gives for the session's model, or the session's own when the model does not offer it", async () => {
  const efforts: string[] = []
  const runWith = (effort: string) =>
    runTurns(
      1,
      (run) => run.send(message("who")),
      undefined,
      { options: { model: "m/a", effort: "low", permissionMode: "ask" } },
      {
        sessionEffort: (picked, model) =>
          Effect.sync(() => {
            efforts.push(`${picked} ${model}`)
            return effort
          }),
      },
    )

  expect(texts(await runWith("medium"))).toEqual([
    "session fake-1 model m/a effort medium mode ask env s1",
  ])
  expect(texts(await runWith("max"))).toEqual([
    "session fake-1 model m/a effort low mode ask env s1",
  ])
  expect(efforts).toEqual(["low m/a", "low m/a"])
})

test("an interrupted turn ends with an interruption, then idle", async () => {
  const outputs = await runTurns(
    1,
    (run) => run.send(message("wait")),
    (run, output) => (output.type === "delta" ? run.interrupt({ openedBy: "wait" }) : Effect.void),
  )

  expect(outputs.slice(-3).map((o) => o.type)).toEqual(["interruption", "usage", "status"])
})

test("an approval answered allow lets the call run; one answered deny fails it", async () => {
  const answer = (allow: boolean) =>
    runTurns(
      1,
      (run) => run.send(message("ask")),
      (run, output) =>
        output.type === "approval_request"
          ? run.respond({ requestId: output.requestId, allow })
          : Effect.void,
    )

  const allowed = await answer(true)
  expect(allowed.find((o) => o.type === "tool_call")).toMatchObject({
    toolCallId: "t1",
    name: "rm",
  })
  expect(allowed.find((o) => o.type === "approval_request")).toMatchObject({
    requestId: expect.stringMatching(/:7$/),
    toolCallId: "t1",
    input: { command: "rm x" },
  })
  expect(allowed.find((o) => o.type === "tool_result")).toMatchObject({
    output: "removed",
    isError: false,
  })
  const denied = await answer(false)
  expect(denied.find((o) => o.type === "tool_result")).toMatchObject({
    output: "declined",
    isError: true,
  })
})

test("a question the agent asks is shown as a Question, and its answer or decline goes back to the agent", async () => {
  const answer = (answers: QuestionAnswer[] | null) =>
    runTurns(
      1,
      (run) => run.send(message("question")),
      (run, output) =>
        output.type === "question_request"
          ? run.respond({ requestId: output.requestId, answers })
          : Effect.void,
    )

  const answered = await answer([
    { question: "Which colour?", choices: ["a teal one"] },
    { question: "Which fruits?", choices: ["Apple", "Pear", "a fig"] },
  ])
  expect(answered.find((o) => o.type === "question_request")).toMatchObject({
    requestId: expect.stringMatching(/:8$/),
    toolCallId: null,
    questions: [
      {
        question: "Which colour?",
        header: "Colour",
        options: [{ label: "Red" }, { label: "Blue" }],
        multiSelect: false,
      },
      { question: "Which fruits?", header: "Fruits", multiSelect: true },
    ],
  })
  expect(texts(answered).map((text) => JSON.parse(text))).toEqual([
    {
      action: "accept",
      content: { q0_custom: "a teal one", q1: ["Apple", "Pear"], q1_custom: "a fig" },
    },
  ])
  expect(texts(await answer(null)).map((text) => JSON.parse(text))).toEqual([{ action: "decline" }])
})

test("an interrupt cancels an open question, and its late answer is ignored", async () => {
  const outputs = await runTurns(
    1,
    (run) => run.send(message("question")),
    (run, output) =>
      output.type === "question_request"
        ? run
            .interrupt({ openedBy: "question" })
            .pipe(Effect.andThen(run.respond({ requestId: output.requestId, answers: [] })))
        : Effect.void,
  )

  expect(outputs.find((o) => o.type === "request_unanswered")).toMatchObject({
    requestId: expect.stringMatching(/:8$/),
  })
  expect(outputs.at(-1)).toMatchObject({ type: "status", status: "idle" })
})

test("a message sent during a turn waits for its end, is read, then runs as the next turn", async () => {
  const outputs = await runTurns(
    2,
    (run) => run.send(message("wait")),
    (run, output) =>
      output.type === "delta" && output.text === "waiting"
        ? run
            .send(message("hello", "second"))
            .pipe(Effect.andThen(run.interrupt({ openedBy: "wait" })))
        : Effect.void,
  )

  const read = outputs.findIndex((o) => o.type === "message_read" && o.messageId === "second")
  expect(outputs[read]).toEqual({ type: "message_read", messageId: "second" })
  expect(read).toBeGreaterThan(outputs.findIndex(idle))
  expect(texts(outputs)).toEqual(["waiting", "you said hello"])
})

test("a Stop for a turn that ended leaves the queued turn the agent started next running", async () => {
  const outputs = await runTurns(
    2,
    (run) => run.send(message("wait", "first")),
    (run, output) => {
      if (output.type === "delta" && output.text === "waiting")
        return run
          .send(message("slow", "second"))
          .pipe(Effect.andThen(run.interrupt({ openedBy: "first" })))
      // The user's Stop for the first turn, reaching the agent once it runs the queued message.
      if (output.type === "message_read" && output.messageId === "second")
        return run.interrupt({ openedBy: "first" })
      return Effect.void
    },
  )

  const second = outputs.slice(
    outputs.findIndex((o) => o.type === "message_read" && o.messageId === "second"),
  )
  expect(second.some((o) => o.type === "interruption")).toBe(false)
  expect(texts(second)).toEqual(["slow done"])
})

test("a message withdrawn before the turn ends is never sent", async () => {
  let idles = 0
  const outputs = await runTurns(
    2,
    (run) => run.send(message("wait")),
    (run, output) => {
      if (output.type === "delta" && output.text === "waiting")
        return run.send(message("gone", "second")).pipe(
          Effect.andThen(run.withdraw("second")),
          Effect.tap((withdrawn) => Effect.sync(() => expect(withdrawn).toBe(true))),
          Effect.andThen(run.interrupt({ openedBy: "wait" })),
        )
      return idle(output) && ++idles === 1 ? run.send(message("hello", "third")) : Effect.void
    },
  )

  expect(outputs.some((o) => o.type === "message_read" && o.messageId === "second")).toBe(false)
  expect(texts(outputs)).toEqual(["waiting", "you said hello"])
})

test("an approval the user answers after an interrupt cancelled it is ignored, not a failure", async () => {
  const outputs = await runTurns(
    1,
    (run) => run.send(message("ask")),
    (run, output) =>
      output.type === "approval_request"
        ? run
            .interrupt({ openedBy: "ask" })
            .pipe(Effect.andThen(run.respond({ requestId: output.requestId, allow: true })))
        : Effect.void,
  )

  expect(outputs.find((o) => o.type === "request_unanswered")).toMatchObject({
    requestId: expect.stringMatching(/:7$/),
  })
  expect(outputs.at(-1)).toMatchObject({ type: "status", status: "idle" })
})

test("a conversation the agent refuses to resume in this folder continues in a new one that gets its history", async () => {
  let idles = 0
  const outputs = await runTurns(
    2,
    (run) => run.send(message("hello")),
    (run, output) => (idle(output) && ++idles === 1 ? run.send(message("again")) : Effect.void),
    { providerSessionId: "elsewhere-1" },
  )

  const restarted = outputs.findIndex((o) => o.type === "conversation_restarted")
  expect(outputs.filter((o) => o.type === "conversation_restarted")).toEqual([
    { type: "conversation_restarted", history: true },
  ])
  expect(outputs[restarted - 1]).toEqual({ type: "provider_session", providerSessionId: "fake-1" })
  expect(outputs.filter((o) => o.type === "provider_session")).toHaveLength(1)
  // Stored once the agent took the prompt carrying the history, not when the session opened.
  expect(restarted).toBeGreaterThan(outputs.findIndex((o) => o.type === "message_read"))
  const [first, second] = texts(outputs)
  expect(first).toContain("continues your session elsewhere-1, which ran in /tmp")
  expect(first).toContain("User: remember kumquat\n\nAgent: OK")
  expect(first).toMatch(/hello$/)
  expect(second).toBe("you said again")
})

test("a conversation the agent no longer lists continues in a new one without history", async () => {
  const outputs = await runTurns(1, (run) => run.send(message("hello")), undefined, {
    providerSessionId: "elsewhere-3",
  })

  expect(outputs).toContainEqual({ type: "conversation_restarted", history: false })
  expect(texts(outputs)[0]).toContain("Its messages could not be carried over.")
})

test("a history that fails to load fails the start and keeps the stored conversation", async () => {
  const outputs: HarnessOutput[] = []
  const error = await Effect.runPromise(
    Effect.gen(function* () {
      const run = yield* (yield* HarnessProvider).start(input({ providerSessionId: "elsewhere-2" }))
      yield* Stream.runForEach(run.events, (o) => Effect.sync(() => outputs.push(o)))
    }).pipe(
      Effect.flip,
      Effect.provide(layerAcp(fakeAgent(), { killGrace: "200 millis" })),
      Effect.scoped,
    ),
  )

  expect(error.message).toContain("storage is locked")
  expect(outputs.some((o) => o.type === "provider_session")).toBe(false)
})

test("a first prompt the agent refuses leaves the new conversation unstored and the history for the next one", async () => {
  let idles = 0
  const outputs = await runTurns(
    2,
    (run) => run.send(message("refuse")),
    (run, output) => (idle(output) && ++idles === 1 ? run.send(message("hello")) : Effect.void),
    { providerSessionId: "elsewhere-1" },
  )

  const first = outputs.findIndex(idle)
  expect(outputs.slice(0, first).some((o) => o.type === "provider_session")).toBe(false)
  expect(outputs.slice(first)).toContainEqual({
    type: "provider_session",
    providerSessionId: "fake-1",
  })
  expect(texts(outputs)[0]).toContain("User: remember kumquat")
})

test("a conversation whose folder was deleted continues in a new one without history", async () => {
  const outputs = await runTurns(1, (run) => run.send(message("hello")), undefined, {
    providerSessionId: "elsewhere-4",
  })

  expect(outputs).toContainEqual({ type: "conversation_restarted", history: false })
  expect(outputs).toContainEqual({ type: "provider_session", providerSessionId: "fake-1" })
})

test("a command left running ends when its process exits, and the turn that reports it ends once quiet", async () => {
  const outputs = await runTurns(2, (run) => run.send(message("background")))

  expect(outputs.find((o) => o.type === "task_started")).toMatchObject({
    taskId: "sh_1",
    toolCallId: "t2",
    kind: "command",
  })
  expect(outputs.find((o) => o.type === "task_ended")).toMatchObject({
    taskId: "sh_1",
    outcome: "completed",
  })
  const ownTurn = outputs.slice(outputs.findIndex(idle) + 1).filter((o) => o.type !== "task_ended")
  expect(ownTurn.map((o) => (o.type === "status" ? o.status : o.type))).toEqual([
    "running",
    "delta",
    "assistant_text",
    "idle",
  ])
})

test("a stopped command ends as stopped", async () => {
  const outputs = await runTurns(
    2,
    (run) => run.send(message("background long")),
    (run, output) => (output.type === "task_started" ? run.stopTask(output.taskId) : Effect.void),
  )

  expect(outputs.find((o) => o.type === "task_ended")).toMatchObject({
    taskId: "sh_1",
    outcome: "stopped",
  })
})

test("two listings of one folder's commands at the same time start one agent process", async () => {
  const agent = fakeAgent()
  const cwd = mkdtempSync(join(tmpdir(), "ivin-acp-"))
  await Effect.runPromise(
    Effect.gen(function* () {
      const { listCommands } = yield* HarnessProvider
      yield* Effect.all([listCommands!(cwd, []), listCommands!(cwd, [])], {
        concurrency: "unbounded",
      })
    }).pipe(Effect.provide(layerAcp(agent, { killGrace: "200 millis" }))),
  )

  expect(readFileSync(join(dirname(agent.args[0]!), "spawns"), "utf8")).toBe("x")
  // The fake agent lists no commands, so each listing waits out the agent's quiet.
}, 5_000)

test("two reads of runOptions at the same time start one agent process and do not wait for commands", async () => {
  const agent = fakeAgent()
  const start = Date.now()
  const [first, second] = await Effect.runPromise(
    Effect.gen(function* () {
      const { runOptions } = yield* HarnessProvider
      return yield* Effect.all([runOptions, runOptions], { concurrency: "unbounded" })
    }).pipe(Effect.provide(layerAcp(agent, { killGrace: "200 millis" }))),
  )

  expect(first.model.values.map((m) => m.value)).toEqual(["m/a", "m/b"])
  expect(second).toEqual(first)
  expect(readFileSync(join(dirname(agent.args[0]!), "spawns"), "utf8")).toBe("x")
  // ask-session waits 1.5s for commands; runOptions must skip that wait.
  expect(Date.now() - start).toBeLessThan(1_200)
}, 5_000)

test("a subagent followed outside ACP starts as a task, and ends as stopped once its session is closed", async () => {
  const outputs = await runTurns(
    1,
    (run) => run.send(message("subagent")),
    (run, output) => (output.type === "task_started" ? run.stopTask(output.taskId) : Effect.void),
    {},
    {
      tasks: { clientMeta: {}, started: () => null, notice: () => null, closeEndsSilently: true },
      watchTasks: (_session, notice) => {
        const timer = setTimeout(
          () =>
            notice({ type: "started", session: "sub-1", toolCallId: "t3", description: "Helper" }),
          50,
        )
        return { stop: () => clearTimeout(timer) }
      },
    },
  )

  expect(outputs.find((o) => o.type === "task_started")).toMatchObject({
    taskId: "sub-1",
    toolCallId: "t3",
    kind: "agent",
    description: "Helper",
  })
  expect(outputs.find((o) => o.type === "task_ended")).toMatchObject({
    taskId: "sub-1",
    outcome: "stopped",
  })
})

test("a session that is not persisted follows no tasks", async () => {
  let watched = 0
  await runTurns(
    1,
    (run) => run.send(message("hello")),
    undefined,
    { persist: false },
    {
      watchTasks: () => {
        watched++
        return { stop: () => {} }
      },
    },
  )

  expect(watched).toBe(0)
})

test("a background command learnt of outside ACP ends its call, and a stop signals its process groups", async () => {
  const daemon = spawn("sleep", ["30"], { detached: true, stdio: "ignore" })
  const outputs = await runTurns(
    1,
    (run) => run.send(message("daemon")),
    (run, output) => (output.type === "task_started" ? run.stopTask(output.taskId) : Effect.void),
    {},
    {
      tasks: {
        clientMeta: {},
        started: () => null,
        notice: () => null,
        commandOf: (input) => (input as { CommandLine: string }).CommandLine,
      },
      watchTasks: (_session, notice) => {
        const timer = setTimeout(
          () =>
            notice({
              type: "command_started",
              taskId: "task-2",
              command: "sleep 30",
              output: "Tool is running as a background task with task id: task-2",
              outputFile: "/tmp/task-2.log",
            }),
          50,
        )
        // Antigravity reports a command it did not cancel itself as finished.
        daemon.once("exit", () =>
          notice({
            type: "ended",
            session: "task-2",
            parent: "task-2",
            outcome: "completed",
            error: null,
            summary: "Command exited with code 143.",
          }),
        )
        return { stop: () => clearTimeout(timer), groupsOf: async () => [daemon.pid!] }
      },
    },
  )

  expect(outputs.find((o) => o.type === "tool_result")).toMatchObject({
    toolCallId: "t4",
    output: "Tool is running as a background task with task id: task-2",
  })
  expect(outputs.find((o) => o.type === "task_started")).toMatchObject({
    taskId: "task-2",
    toolCallId: "t4",
    kind: "command",
  })
  expect(outputs.find((o) => o.type === "task_ended")).toMatchObject({
    taskId: "task-2",
    outcome: "stopped",
  })
  expect(daemon.signalCode).toBe("SIGTERM")
})

test("a background command stopped with no process left to signal ends as stopped", async () => {
  const outputs = await runTurns(
    1,
    (run) => run.send(message("daemon")),
    (run, output) => (output.type === "task_started" ? run.stopTask(output.taskId) : Effect.void),
    {},
    {
      tasks: {
        clientMeta: {},
        started: () => null,
        notice: () => null,
        commandOf: (input) => (input as { CommandLine: string }).CommandLine,
      },
      watchTasks: (_session, notice) => {
        const timer = setTimeout(
          () =>
            notice({
              type: "command_started",
              taskId: "task-2",
              command: "sleep 30",
              output: "",
              outputFile: null,
            }),
          50,
        )
        return { stop: () => clearTimeout(timer), groupsOf: async () => [] }
      },
    },
  )

  expect(outputs.find((o) => o.type === "task_ended")).toMatchObject({
    taskId: "task-2",
    outcome: "stopped",
  })
})

test("a background command whose processes cannot be told is not stopped, and ends as Antigravity reports it", async () => {
  const outputs = await runTurns(
    1,
    (run) => run.send(message("daemon")),
    (run, output) => (output.type === "task_started" ? run.stopTask(output.taskId) : Effect.void),
    {},
    {
      tasks: {
        clientMeta: {},
        started: () => null,
        notice: () => null,
        commandOf: (input) => (input as { CommandLine: string }).CommandLine,
      },
      watchTasks: (_session, notice) => {
        const timers = [
          setTimeout(
            () =>
              notice({
                type: "command_started",
                taskId: "task-2",
                command: "sleep 30",
                output: "",
                outputFile: null,
              }),
            50,
          ),
          setTimeout(
            () =>
              notice({
                type: "ended",
                session: "task-2",
                parent: "task-2",
                outcome: "completed",
                error: null,
              }),
            250,
          ),
        ]
        return { stop: () => timers.forEach(clearTimeout), groupsOf: async () => null }
      },
    },
  )

  expect(outputs.filter((o) => o.type === "task_ended")).toMatchObject([
    { taskId: "task-2", outcome: "completed" },
  ])
})
