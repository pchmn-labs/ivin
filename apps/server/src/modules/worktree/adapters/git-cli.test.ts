import { Effect, Layer } from "effect"
import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { ProjectTrust } from "../../project/usecases/project-trust.ts"
import { Git } from "../usecases/git.ts"
import { layerGitCliWith } from "./git-cli.ts"

// Spawns a shell, sleep and pgrep.
vi.setConfig({ testTimeout: 5_000 })

let dir: string
let path: string | undefined

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "ivin-git-cli-")))
  path = process.env["PATH"]
})

afterEach(() => {
  process.env["PATH"] = path
  rmSync(dir, { recursive: true, force: true })
})

const trustAll = Layer.succeed(ProjectTrust)({
  isTrusted: () => Effect.succeed(true),
  trust: () => Effect.void,
})

// A process of this run's fake git, found by its unique argument.
const isRunning = (marker: string) => {
  try {
    execFileSync("pgrep", ["-f", `sleep ${marker}`])
    return true
  } catch {
    return false
  }
}

test("a git command that never exits fails with a GitError naming it, and its process is killed", async () => {
  const marker = String(600_000 + Math.floor(Math.random() * 100_000))
  writeFileSync(join(dir, "git"), `#!/bin/sh\nexec sleep ${marker}\n`)
  chmodSync(join(dir, "git"), 0o755)
  process.env["PATH"] = `${dir}${delimiter}${path ?? ""}`

  const error = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Git).listBranches(dir).pipe(Effect.flip)
    }).pipe(
      Effect.provide(
        layerGitCliWith({ short: "300 millis", long: "1 minutes" }).pipe(Layer.provide(trustAll)),
      ),
    ),
  )

  expect(error._tag).toBe("GitError")
  expect(error.message).toBe("git for-each-ref did not finish within 300 millis")
  await expect.poll(() => isRunning(marker)).toBe(false)
})

test("ignoredFolders lists the ignored folders without a tracked file, not the ignored files", async () => {
  const run = (...args: string[]) => execFileSync("git", args, { cwd: dir })
  run("init", "-q")
  writeFileSync(join(dir, ".gitignore"), "node_modules/\ndist/\n*.log\n")
  for (const folder of ["node_modules/pkg", "dist", "src"])
    mkdirSync(join(dir, folder), { recursive: true })
  writeFileSync(join(dir, "node_modules/pkg/index.js"), "")
  writeFileSync(join(dir, "dist/kept.js"), "")
  writeFileSync(join(dir, "src/debug.log"), "")
  run("add", "-f", "dist/kept.js")

  const folders = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Git).ignoredFolders(dir)
    }).pipe(
      Effect.provide(
        layerGitCliWith({ short: "5 seconds", long: "1 minutes" }).pipe(Layer.provide(trustAll)),
      ),
    ),
  )

  expect([...folders]).toEqual(["node_modules"])
})

test("deleteBranch keeps a branch that moved or is checked out, and deletes its upstream with it", async () => {
  const run = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=ivin",
        "-c",
        "user.email=ivin@example.com",
        "-c",
        "commit.gpgsign=false",
      ].concat(args),
      { cwd: dir, encoding: "utf8" },
    ).trim()
  run("init", "-q", "-b", "main")
  run("commit", "-q", "--allow-empty", "-m", "first")
  const read = run("rev-parse", "HEAD")
  run("commit", "-q", "--allow-empty", "-m", "second")
  const tip = run("rev-parse", "HEAD")
  run("branch", "feat")
  run("config", "branch.feat.merge", "refs/heads/feat")
  const remove = (branch: string, commit: string) =>
    Effect.runPromise(
      Effect.gen(function* () {
        return yield* (yield* Git).deleteBranch(dir, branch, commit).pipe(
          Effect.as("deleted"),
          Effect.catch(() => Effect.succeed("kept")),
        )
      }).pipe(
        Effect.provide(
          layerGitCliWith({ short: "5 seconds", long: "1 minutes" }).pipe(Layer.provide(trustAll)),
        ),
      ),
    )

  expect(await remove("feat", read)).toBe("kept")
  expect(await remove("main", tip)).toBe("kept")
  expect(await remove("feat", tip)).toBe("deleted")
  expect(run("branch", "--format=%(refname:short)")).toBe("main")
  expect(run("config", "--local", "--list")).not.toContain("branch.feat")
})

test("a submodule counts as initialized once cloned, even by hand with its git folder inside it", async () => {
  const run = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
      cwd,
      encoding: "utf8",
    }).trim()
  const lib = join(dir, "lib")
  const repo = join(dir, "repo")
  for (const folder of [lib, repo]) {
    mkdirSync(folder)
    run(folder, "init", "-q")
  }
  run(lib, "commit", "-q", "--allow-empty", "-m", "first")
  run(repo, "update-index", "--add", "--cacheinfo", `160000,${run(lib, "rev-parse", "HEAD")},sub`)
  const isInitialized = () =>
    Effect.runPromise(
      Effect.flatMap(Git, (git) => git.hasInitializedSubmodules(repo)).pipe(
        Effect.provide(
          layerGitCliWith({ short: "5 seconds", long: "1 minutes" }).pipe(Layer.provide(trustAll)),
        ),
      ),
    )

  expect(await isInitialized()).toBe(false)
  run(repo, "clone", "-q", lib, "sub")
  expect(await isInitialized()).toBe(true)
})
