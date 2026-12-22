import { spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import {
  RpcError,
  rpcConnection,
} from "../../packages/harness/src/modules/acp/adapters/json-rpc.ts"
import {
  capabilitiesOf,
  initializeParams,
  sessionParams,
} from "../../packages/harness/src/modules/acp/rules/capabilities.ts"
import {
  type ConfigCategory,
  configChange,
  configOptionsOf,
  currentValue,
} from "../../packages/harness/src/modules/acp/rules/config-options.ts"
import { permissionOutcome } from "../../packages/harness/src/modules/acp/rules/permission-answer.ts"
import { promptBlocks } from "../../packages/harness/src/modules/acp/rules/prompt-blocks.ts"
import {
  type Recording,
  type Wait,
  firstOptions,
  redactMessage,
  updateKind,
} from "../record-opencode-fixture/recording.ts"

export type Outcome = { ok: true; lines: number } | { ok: false; reason: string }

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined

// Trim the verbose `models.availableModels` list too, keeping only `currentModelId`, and strip account tier metadata.
const redactAgy = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(redactAgy)
  if (typeof value !== "object" || value === null) return value
  const record = value as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key]) => key !== "_meta")
      .map(([key, item]) => {
        if (key === "models" && typeof item === "object" && item !== null) {
          const current = field(item, "currentModelId")
          const available = field(item, "availableModels")
          return [
            key,
            {
              ...(item as Record<string, unknown>),
              availableModels: Array.isArray(available)
                ? available.filter((model) => field(model, "modelId") === current)
                : available,
            },
          ]
        }
        return [key, redactAgy(item)]
      }),
  )
}

export const record = async (recording: Recording, fixturesDir: string): Promise<Outcome> => {
  const cwd = mkdtempSync(join(tmpdir(), "ivin-record-"))
  writeFileSync(join(cwd, "note.txt"), "hello world\n")
  // Longest first: the real path holds the one tmpdir() gives.
  const folders = [...new Set([realpathSync(cwd), cwd])].sort((a, b) => b.length - a.length)
  const redaction = { home: homedir(), folders }
  const mode = recording.permissionMode === "manual" ? "default" : recording.permissionMode
  const child = spawn("agy", ["acp"], {
    cwd,
    env: process.env,
    stdio: ["pipe", "pipe", "inherit"],
  })
  child.stdin.on("error", () => {})
  const exited = new Promise<Error | null>((resolve) => {
    child.once("error", resolve)
    child.once("close", () => resolve(null))
  })
  const written: string[] = []
  const waiters = new Set<{ update: string; resolve: () => void }>()
  const rpc = rpcConnection(child.stdin, child.stdout, {
    onMessage: (from, message) => {
      const redacted = redactMessage(message, redaction)
      if (redacted !== null) written.push(JSON.stringify({ from, message: redactAgy(redacted) }))
      for (const waiter of waiters)
        if (updateKind(message) === waiter.update) {
          waiters.delete(waiter)
          waiter.resolve()
        }
    },
    onRequest: (id, method, params) => {
      if (method === "elicitation/create") return rpc.respond(id, firstOptions(params))
      if (method !== "session/request_permission") return
      const tool = field(field(params, "toolCall"), "name")
      const allow = typeof tool === "string" && recording.allow.includes(tool)
      rpc.respond(id, permissionOutcome(params, allow))
    },
  })
  const waitFor = (wait: Wait) =>
    "ms" in wait
      ? sleep(wait.ms)
      : new Promise<void>((resolve) => waiters.add({ update: wait.update, resolve }))

  const run = async () => {
    const capabilities = capabilitiesOf(await rpc.request("initialize", initializeParams()))
    const opened = await rpc.request("session/new", sessionParams(cwd, [], capabilities))
    const sessionId = field(opened, "sessionId") as string
    let options = configOptionsOf(opened) ?? []
    const wanted: [ConfigCategory, string | null][] = [
      ["model", recording.model],
      ["thought_level", recording.effort],
      ["mode", mode],
    ]
    for (const [category, value] of wanted) {
      if (value === null || currentValue(options, category) === value) continue
      const change = configChange(options, category, value)
      if (change === null) throw new Error(`Antigravity does not offer ${value} as ${category}`)
      options =
        configOptionsOf(await rpc.request("session/set_config_option", { sessionId, ...change })) ??
        options
    }
    const prompts: Promise<unknown>[] = []
    let lost: unknown = null
    for (const { wait, action } of recording.steps) {
      if (wait !== null) await waitFor(wait)
      if (action.type === "interrupt") rpc.notify("session/cancel", { sessionId })
      else {
        const message = { id: "recorded", text: action.text, images: [] }
        // A failed turn is part of the fixture; a lost connection is not.
        prompts.push(
          rpc
            .request("session/prompt", { sessionId, prompt: promptBlocks([message], false) })
            .catch((error: unknown) => {
              if (!(error instanceof RpcError && error.code !== null)) lost = error
            }),
        )
      }
    }
    await Promise.all(prompts)
    if (lost !== null) throw lost
    if (recording.after !== null) await waitFor(recording.after)
  }

  let timer: NodeJS.Timeout | undefined
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), recording.timeoutMs)
  })
  const ended = await Promise.race([
    run().then(
      () => "done" as const,
      (error: unknown) => error,
    ),
    exited.then((error) => error ?? new Error("agy exited before the end")),
    timedOut,
  ])
  clearTimeout(timer)
  child.kill("SIGTERM")
  await exited
  rmSync(cwd, { recursive: true, force: true })

  if (ended === "timeout") return { ok: false, reason: `timed out after ${recording.timeoutMs} ms` }
  if (ended !== "done")
    return { ok: false, reason: ended instanceof Error ? ended.message : String(ended) }
  mkdirSync(fixturesDir, { recursive: true })
  writeFileSync(
    join(fixturesDir, `${recording.name}.jsonl`),
    written.map((line) => `${line}\n`).join(""),
  )
  return { ok: true, lines: written.length }
}
