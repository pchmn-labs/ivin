// pnpm bench <before> <after>: compares the packaged apps of two versions of ivin (docs/benchmark.md).
import { spawn, type ChildProcess } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { listProcesses } from "../e2e/processes.ts"
import { makeFakeAgents, sleep } from "./bench-app.ts"
import { parseOptions, type VersionName } from "./compare.ts"
import type { Plan } from "./measure.ts"
import { addWorktree, buildApp, measureSize, removeWorktree, resolveCommit } from "./versions.ts"

const options = parseOptions(process.argv.slice(2))
if (typeof options === "string") {
  console.error(options)
  process.exit(2)
}
if (process.platform !== "darwin") {
  console.error("pnpm bench measures the macOS app and runs only on macOS.")
  process.exit(2)
}

const commits = { before: resolveCommit(options.before), after: resolveCommit(options.after) }

// Short, because the path of the CLI's socket in it is limited to 104 bytes.
const dir = mkdtempSync("/private/tmp/ivin-bench-")
const worktrees = new Set<string>()
const groups = new Set<ChildProcess>()

// Each child leads its own process group, so stopping it stops what it started.
const track = (child: ChildProcess) => {
  groups.add(child)
  child.on("exit", () => groups.delete(child))
}

const kill = (pid: number) => {
  try {
    process.kill(pid, "SIGKILL")
  } catch {
    // It ended since it was listed.
  }
}

const cleanUp = async (): Promise<void> => {
  for (const child of groups) if (child.pid !== undefined) kill(-child.pid)
  // The apps and agents lead groups of their own, but each one's command names the folder of this run.
  for (let i = 0; i < 20; i++) {
    const left = listProcesses().filter(({ command }) => command.includes(dir))
    if (left.length === 0) break
    for (const { pid } of left) kill(pid)
    await sleep(100)
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  for (const worktree of worktrees) {
    try {
      removeWorktree(worktree)
    } catch {
      // An interrupted `git worktree add` has already removed its own.
    }
  }
}

let cleaning: Promise<void> | undefined
const finish = async (code: number): Promise<never> => {
  await (cleaning ??= cleanUp())
  process.exit(code)
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    if (cleaning === undefined) console.error("\nStopping: removing what this run made…")
    void finish(130)
  })
}

// Two refs of one commit share a build.
const buildCommit = async (commit: string) => {
  const worktree = join(dir, commit.slice(0, 12))
  worktrees.add(worktree)
  addWorktree(worktree, commit)
  const app = await buildApp(worktree, track)
  return { app, size: measureSize(app, `${worktree}.zip`) }
}

const measure = (plan: Plan): Promise<number> =>
  new Promise((resolve, reject) => {
    const file = join(dir, "plan.json")
    writeFileSync(file, JSON.stringify(plan))
    const script = fileURLToPath(new URL("measure.ts", import.meta.url))
    const child = spawn(process.execPath, [script, file], {
      stdio: ["ignore", "inherit", "inherit"],
      detached: true,
    })
    track(child)
    child.on("error", reject)
    child.on("exit", (code) => resolve(code ?? 1))
  })

try {
  // Keeps the Mac awake until this process ends.
  spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" }).unref()
  console.error(`Building ${options.before} and ${options.after}…`)
  const builds = new Map(
    [...new Set(Object.values(commits))].map((commit) => [commit, buildCommit(commit)]),
  )
  await Promise.all(builds.values())
  const agents = join(dir, "agents")
  makeFakeAgents(agents)
  const version = async (name: VersionName): Promise<Plan["versions"][number]> => {
    const profile = join(dir, name)
    mkdirSync(profile)
    return {
      name,
      profile,
      savedProfile: `${profile}-saved`,
      agents,
      ...(await builds.get(commits[name])!),
    }
  }
  const time = new Date().toISOString().slice(0, 19).replaceAll(":", "-")
  const code = await measure({
    versions: [await version("before"), await version("after")],
    only: options.only,
    traces: options.profile
      ? fileURLToPath(new URL(`../bench-traces/${time}`, import.meta.url))
      : null,
  })
  await finish(code)
} catch (error) {
  // An interrupted build fails too, and its clean-up is already under way.
  if (cleaning === undefined) console.error(error instanceof Error ? error.message : error)
  await finish(1)
}
