import { Effect, Queue } from "effect"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { expect, inject, test } from "vitest"
import type {} from "../../../../../../tools/test-setup/cli-global-setup.ts"
import { makePluginWorkers } from "./plugin-workers.ts"

test("a worker past its heap limit stops, and names the plugin that held it", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "ivin-heap-")), "hungry.mjs")
  writeFileSync(
    file,
    `export const activate = (ctx) => {
  ctx.setInterval(() => { const kept = []; while (true) kept.push(new Array(1e5).fill(Math.random())) }, 10)
}`,
  )
  const workers = makePluginWorkers(
    join(dirname(inject("pluginHostEntry")), "plugin-worker.js"),
    32,
  )
  try {
    await workers.activate({ id: "hungry", file, group: "shared", dataDir: null })
    const stop = await Effect.runPromise(Queue.take(workers.stops))
    expect(stop).toMatchObject({ group: "shared", culprit: { id: "hungry" } })
    expect(stop.reason).toMatch(/memory/i)
  } finally {
    await workers.stopAll()
  }
}, 30_000)

test("a group's worker ends with its last active plugin and starts again for the next", async () => {
  const folder = mkdtempSync(join(tmpdir(), "ivin-idle-"))
  const file = join(folder, "calm.mjs")
  writeFileSync(file, "export const activate = () => {}")
  const workers = makePluginWorkers(join(dirname(inject("pluginHostEntry")), "plugin-worker.js"))
  try {
    await workers.activate({ id: "calm", file, group: "shared", dataDir: folder })
    await workers.activate({ id: "calmer", file, group: "shared", dataDir: folder })
    await workers.deactivate("calm")
    await workers.ping("shared")
    expect(workers.culprit("shared")).toBeNull()
    expect(workers.isRunning("shared")).toBe(true)
    await workers.deactivate("calmer")
    expect(workers.isRunning("shared")).toBe(false)
    await workers.activate({ id: "calm", file, group: "shared", dataDir: folder })
    expect(workers.isRunning("shared")).toBe(true)
    const stopped = await Effect.runPromise(Queue.size(workers.stops))
    expect(stopped).toBe(0)
  } finally {
    await workers.stopAll()
  }
}, 30_000)
