import { execFile } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { promisify } from "node:util"
import type { TestProject } from "vitest/node"

declare module "vitest" {
  export interface ProvidedContext {
    cliPath: string
    pluginHostEntry: string
  }
}

const execFileAsync = promisify(execFile)
const cliFolder = join(import.meta.dirname, "../../apps/cli")
const serverFolder = join(import.meta.dirname, "../../apps/server")

const bundlePluginHost = async (outDir: string) => {
  const require = createRequire(import.meta.url)
  const rolldownUrl = pathToFileURL(require.resolve("rolldown", { paths: [serverFolder] })).href
  const { rolldown } = (await import(rolldownUrl)) as {
    rolldown: (options: { input: Record<string, string>; platform: "node" }) => Promise<{
      write: (options: { dir: string; format: "esm"; entryFileNames: string }) => Promise<unknown>
      close: () => Promise<void>
    }>
  }
  const build = await rolldown({
    input: {
      "plugin-host": join(serverFolder, "src/plugin-host.ts"),
      "plugin-worker": join(serverFolder, "src/plugin-worker.ts"),
    },
    platform: "node",
  })
  await build.write({ dir: outDir, format: "esm", entryFileNames: "[name].js" })
  await build.close()
}

// Built once for the run: avoids rebuilding the CLI per file and re-parsing TS/Effect on every plugin-host spawn.
export default async function setup(project: TestProject) {
  const cliOutDir = mkdtempSync(join(tmpdir(), "ivin-cli-"))
  const hostOutDir = mkdtempSync(join(tmpdir(), "ivin-plugin-host-"))
  await Promise.all([
    execFileAsync("pnpm", ["run", "build", "--out-dir", cliOutDir], { cwd: cliFolder }),
    bundlePluginHost(hostOutDir),
  ])
  project.provide("cliPath", join(cliOutDir, "ivin.js"))
  project.provide("pluginHostEntry", join(hostOutDir, "plugin-host.js"))
  return () => {
    rmSync(cliOutDir, { recursive: true, force: true })
    rmSync(hostOutDir, { recursive: true, force: true })
  }
}
