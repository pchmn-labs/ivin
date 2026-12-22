// Stands in for `claude`, `opencode` and `agy`: the first argument is the name it was started under.
const fs = require("node:fs")
const { randomUUID } = require("node:crypto")
const { createInterface } = require("node:readline")

const [name, ...args] = process.argv.slice(2)
// About what a real CLI takes to answer its first request.
const START_MS = 700

const note = (event) =>
  fs.appendFileSync(
    process.env.IVIN_BENCH_AGENT_LOG,
    `${JSON.stringify({ name, event, at: Date.now() })}\n`,
  )
const out = (line) => process.stdout.write(`${JSON.stringify(line)}\n`)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

note("start")
process.stdout.on("error", () => {})
process.on("SIGTERM", () => process.exit(0))

const runAcp = () => {
  const results = {
    initialize: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] },
    "session/new": { sessionId: `s${process.pid}` },
  }
  const input = createInterface({ input: process.stdin })
  const answer = async (text) => {
    const { id, method } = JSON.parse(text)
    if (id === undefined || !method) return
    await sleep(START_MS)
    out({ jsonrpc: "2.0", id, result: results[method] ?? {} })
  }
  input.on("line", (text) => void answer(text))
  input.on("close", () => process.exit(0))
}

const runClaude = () => {
  const resumed = args.indexOf("--resume")
  const session_id = resumed === -1 ? randomUUID() : args[resumed + 1]
  let messages = 0
  const emit = (line) => out({ session_id, parent_tool_use_id: null, ...line })
  const event = (event) => emit({ type: "stream_event", event })
  const nextId = () => `msg_${process.pid}_${++messages}`
  const assistant = (id, content) =>
    emit({ type: "assistant", message: { id, type: "message", role: "assistant", content } })
  const toolResult = (tool_use_id, content) =>
    emit({
      type: "user",
      message: { role: "user", content: [{ type: "tool_result", tool_use_id, content }] },
    })
  const bash = (id, command) => ({ type: "tool_use", id, name: "Bash", input: { command } })

  const streamText = async (parts, beforePart) => {
    const id = nextId()
    event({
      type: "message_start",
      message: { id, type: "message", role: "assistant", content: [] },
    })
    event({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } })
    for (const [index, text] of parts.entries()) {
      await beforePart(index)
      event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } })
    }
    return { id, block: { type: "text", text: parts.join("") } }
  }
  const endMessage = () => {
    event({ type: "content_block_stop", index: 0 })
    event({ type: "message_stop" })
  }

  // Sending to 40 sessions takes seconds, so they all wait for the bench to say when to start.
  const startTime = async (id) => {
    for (;;) {
      try {
        return Number(fs.readFileSync(`${process.env.IVIN_BENCH_AGENT_LOG}.go-${id}`, "utf8"))
      } catch {
        await sleep(50)
      }
    }
  }

  const stream = async (label, steps, deltas, paceMs, id) => {
    const at = await startTime(id)
    for (let step = 0; step < steps; step++) {
      const parts = Array.from({ length: deltas }, (_, delta) => {
        const word = `w${id}-${step}-${delta}`
        return delta % 12 === 11 ? `${word}\n\n` : `see \`src/file-${delta}.ts:4\` ${word} `
      })
      // Paced by the clock, so a busy machine does not lower the load.
      const { id: messageId, block } = await streamText(parts, (delta) =>
        sleep(Math.max(0, at + (step * deltas + delta) * paceMs - Date.now())),
      )
      assistant(messageId, [block, bash(`tool_${messageId}`, `echo ${step}`)])
      endMessage()
      toolResult(`tool_${messageId}`, `r${id}-${step}`)
    }
    const end = `BENCH DONE ${label} ${id}`
    note(end)
    assistant(nextId(), [{ type: "text", text: end }])
  }

  // Each step is stored as two events: the tool call and its result.
  const fill = async (events) => {
    for (let step = 0; step < events / 2; step++) {
      const id = nextId()
      // Not Bash, after which the server runs git: 15,000 of them would take minutes.
      const input = { file_path: `src/file-${step % 50}.ts` }
      assistant(id, [{ type: "tool_use", id: `tool_${id}`, name: "Read", input }])
      toolResult(`tool_${id}`, `line ${step} ${"x".repeat(200)}`)
      if (step % 50 === 49) await sleep(20)
    }
    assistant(nextId(), [{ type: "text", text: `BENCH FILLED ${events}` }])
  }

  const turn = async (text) => {
    emit({ type: "system", subtype: "status", status: "requesting" })
    const [command, ...rest] = text.split(" ")
    if (command === "stream") await stream(rest[0], ...rest.slice(1).map(Number))
    else if (command === "fill") await fill(Number(rest[0]))
    else {
      const { id, block } = await streamText([`echo: ${text}`], () => undefined)
      assistant(id, [block])
      endMessage()
      note(block.text)
    }
    emit({
      type: "result",
      subtype: "success",
      is_error: false,
      result: "",
      total_cost_usd: 0,
      usage: {
        input_tokens: 1,
        output_tokens: 1,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    })
  }

  const input = createInterface({ input: process.stdin })
  const read = async (text) => {
    const line = JSON.parse(text)
    if (line.type === "user") {
      if (line.uuid) {
        emit({ type: "command_lifecycle", command_uuid: line.uuid, state: "started" })
      }
      const { content } = line.message
      await turn(
        typeof content === "string"
          ? content
          : (content.find((p) => p.type === "text")?.text ?? ""),
      )
    } else if (line.type === "control_request") {
      const starting = line.request.subtype === "initialize"
      if (starting) await sleep(START_MS)
      emit({
        type: "control_response",
        response: {
          subtype: "success",
          request_id: line.request_id,
          response: starting ? { models: [] } : { still_queued: [] },
        },
      })
    }
  }
  input.on("line", (text) => void read(text))
  input.on("close", () => process.exit(0))
}

if (name === "claude" && args.includes("--input-format")) runClaude()
else if (name !== "claude" && args.includes("acp")) runAcp()
else process.exit(1)
