import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import type { Harness } from "@ivin/contracts/harness"
import { Context, Effect, Layer, Stream } from "effect"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { layerAgy } from "../modules/agy/adapters/agy-provider.ts"
import { layerClaude } from "../modules/claude/adapters/claude-provider.ts"
import { layerOpenCode } from "../modules/opencode/adapters/opencode-provider.ts"
import { HarnessProvider, type StartInput } from "./harness-provider.ts"
import { HarnessVariables, type Variables } from "./harness-variables.ts"

vi.setConfig({ testTimeout: 30_000 })

const NAMES = ["OF_CLAUDE", "OF_OPENCODE", "OF_AGY", "SHARED", "IVIN_SESSION_ID"]
const CONFIG = "OPENCODE_CONFIG_CONTENT"
let log = ""
const path = process.env["PATH"]

// Three programs that each write their arguments and variables to the log, then fail.
beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), "ivin-harness-variables-"))
  log = join(dir, "log")
  writeFileSync(log, "")
  for (const name of ["claude", "opencode", "agy"]) {
    writeFileSync(
      join(dir, name),
      `#!/usr/bin/env node
const env = Object.fromEntries(${JSON.stringify([...NAMES, CONFIG])}.flatMap((name) => process.env[name] === undefined ? [] : [[name, process.env[name]]]))
require("node:fs").appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2).join(" "), env }) + "\\n")
process.exit(1)
`,
    )
    chmodSync(join(dir, name), 0o755)
  }
  process.env["PATH"] = `${dir}:${path}`
})
afterEach(() => {
  process.env["PATH"] = path
})

const started = (): { args: string; env: Record<string, string> }[] =>
  readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line))

const input = (overrides: Partial<StartInput> = {}): StartInput => ({
  sessionId: "s1",
  cwd: tmpdir(),
  extraDirectories: [],
  options: { model: "m", effort: "", permissionMode: "manual" },
  providerSessionId: null,
  ...overrides,
})

const layers = { claude: layerClaude, opencode: layerOpenCode, agy: layerAgy }

const withProvider = <A>(
  harness: keyof typeof layers,
  variables: (harness: Harness) => Variables,
  use: (provider: HarnessProvider["Service"]) => Effect.Effect<A, unknown>,
) =>
  Effect.runPromise(
    Effect.flatMap(HarnessProvider, use).pipe(
      Effect.provide(
        layers[harness].pipe(
          Layer.provide(
            Layer.succeedContext(
              Context.make(HarnessVariables, (id: Harness) => Effect.sync(() => variables(id))),
            ),
          ),
        ),
      ),
    ),
  )

const run = (provider: HarnessProvider["Service"], overrides?: Partial<StartInput>) =>
  provider.start(input(overrides)).pipe(
    Effect.flatMap(({ events }) => Stream.runDrain(events)),
    Effect.scoped,
    Effect.exit,
  )

test.each([
  ["claude", "OF_CLAUDE"],
  ["opencode", "OF_OPENCODE"],
  ["agy", "OF_AGY"],
] as const)("every process of %s has its own variables and no other harness's", async (id, own) => {
  const all: Partial<Record<Harness, Variables>> = {
    claude: { OF_CLAUDE: "1" },
    opencode: { OF_OPENCODE: "1" },
    agy: { OF_AGY: "1" },
  }
  const processes = await withProvider(
    id,
    (harness) => all[harness] ?? {},
    (provider) =>
      Effect.gen(function* () {
        const starts: Record<string, number> = {}
        for (const [kind, effect] of Object.entries({
          session: run(provider),
          title: Effect.exit(provider.completeText!("hi")),
          models: Effect.exit(provider.runOptions),
          commands: Effect.exit(provider.listCommands!(tmpdir(), [])),
          version: Effect.exit(provider.updates!.installedVersion),
          update: Effect.exit(provider.updates!.update),
        })) {
          const before = started().length
          yield* effect
          starts[kind] = started().length - before
        }
        return starts
      }),
  )

  expect(processes).toEqual({
    session: 1,
    title: 1,
    models: 1,
    commands: 1,
    version: 1,
    update: 1,
  })
  for (const { env } of started()) {
    expect(Object.keys(env).filter((name) => name.startsWith("OF_"))).toEqual([own])
  }
})

test.each(["claude", "opencode"] as const)(
  "a run of %s puts the user's variables over a plugin's, and ivin's over both",
  async (id) => {
    await withProvider(
      id,
      () => ({ SHARED: "user", IVIN_SESSION_ID: "user" }),
      (provider) => run(provider, { env: { SHARED: "plugin", OF_AGY: "plugin" } }),
    )

    expect(started()[0]!.env).toMatchObject({
      SHARED: "user",
      OF_AGY: "plugin",
      IVIN_SESSION_ID: "s1",
    })
  },
)

test("OpenCode's own configuration from the user's variables is kept in its sessions and titles", async () => {
  await withProvider(
    "opencode",
    () => ({ [CONFIG]: JSON.stringify({ theme: "mine" }) }),
    (provider) => Effect.andThen(run(provider), Effect.exit(provider.completeText!("hi"))),
  )

  const configs = started().map(({ env }) => JSON.parse(env[CONFIG]!))
  expect(configs).toHaveLength(2)
  for (const config of configs) {
    expect(config).toMatchObject({ theme: "mine", agent: expect.anything() })
  }
})

test("Claude Code's skills and session files are looked for where CLAUDE_CONFIG_DIR now is", async () => {
  const folder = mkdtempSync(join(tmpdir(), "ivin-claude-config-"))
  const file = join(folder, "projects", "-dev-ivin", "conversation-1.jsonl")
  mkdirSync(join(folder, "projects", "-dev-ivin"), { recursive: true })
  writeFileSync(file, "")
  let variables: Variables = {}

  const [before, after] = await withProvider(
    "claude",
    () => variables,
    ({ skillsFolder, providerFiles }) =>
      Effect.gen(function* () {
        const found = Effect.all([skillsFolder, providerFiles("conversation-1")])
        const before = yield* found
        variables = { CLAUDE_CONFIG_DIR: folder }
        return [before, yield* found] as const
      }),
  )

  expect(before[0]).not.toBe(join(folder, "skills"))
  expect(before[0]?.startsWith(homedir()) || process.env["CLAUDE_CONFIG_DIR"]).toBeTruthy()
  expect(before[1]).toEqual([])
  expect(after).toEqual([join(folder, "skills"), [file]])
})
