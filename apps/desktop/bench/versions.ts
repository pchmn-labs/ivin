import { execFileSync, spawn, type ChildProcess } from "node:child_process"
import { closeSync, openSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../..", import.meta.url))

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })

export const resolveCommit = (ref: string): string => {
  try {
    return git("rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`).trim()
  } catch {
    throw new Error(`"${ref}" is not a commit, branch or tag of this repository`)
  }
}

export const addWorktree = (dir: string, commit: string): void => {
  git("worktree", "add", "--detach", dir, commit)
}

export const removeWorktree = (dir: string): void => {
  // Twice --force also removes a worktree still locked by an interrupted `git worktree add`.
  git("worktree", "remove", "--force", "--force", dir)
}

const run = (
  command: string,
  args: ReadonlyArray<string>,
  cwd: string,
  log: string,
  onStart: (child: ChildProcess) => void,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const output = openSync(log, "a")
    const child = spawn(command, args, { cwd, stdio: ["ignore", output, output], detached: true })
    closeSync(output)
    onStart(child)
    child.on("error", reject)
    child.on("exit", (code) => {
      if (code === 0) return resolve()
      const tail = readFileSync(log, "utf8").split("\n").slice(-30).join("\n")
      reject(new Error(`${command} ${args.join(" ")} failed in ${cwd}:\n${tail}`))
    })
  })

export const buildApp = async (
  worktree: string,
  onStart: (child: ChildProcess) => void,
): Promise<string> => {
  const log = `${worktree}.log`
  await run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], worktree, log, onStart)
  await run("pnpm", ["package"], worktree, log, onStart)
  return join(worktree, "apps/desktop/release/mac-arm64/ivin.app")
}

export interface AppSize {
  readonly bytes: number
  readonly files: number
  readonly zipBytes: number
}

export const measureSize = (app: string, zip: string): AppSize => {
  const files = readdirSync(app, { recursive: true, withFileTypes: true }).filter((entry) =>
    entry.isFile(),
  )
  // The command the release workflow makes its zip with.
  execFileSync("ditto", ["-c", "-k", "--keepParent", app, zip])
  return {
    bytes: files.reduce((sum, file) => sum + statSync(join(file.parentPath, file.name)).size, 0),
    files: files.length,
    zipBytes: statSync(zip).size,
  }
}
