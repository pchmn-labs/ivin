import type { MiniApp, MiniAppRun, MiniAppRunState } from "@ivin/contracts/mini-app"
import { Effect } from "effect"
import { existsSync } from "node:fs"
import { basename, dirname, join, relative } from "node:path"
import { checkoutOf } from "./app-create.ts"
import { CommandFailed, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"

export const appNameOf = (input: Input, command: string) => {
  const name = input.positionals[0]?.trim() ?? ""
  return name === ""
    ? new UsageError({ message: `ivin app ${command} needs a mini-app name.` })
    : name
}

export const stateText = (state: MiniAppRunState) => {
  switch (state._tag) {
    case "stopped":
      return "stopped"
    case "installing":
      return "installing"
    case "starting":
      return state.restarts === 0 ? "starting" : `starting (restarted ${state.restarts} times)`
    case "running":
      return `running on port ${state.port}`
    case "failed":
      return `failed after ${state.restarts} restarts: ${state.reason}`
  }
}

export const runFolderText = (run: MiniAppRun) =>
  `${run.folder}${run.sessionId === null ? "" : ", edit mode"}`

export const runText = (run: MiniAppRun) => `${stateText(run.state)} (${runFolderText(run)})`

// The copy of a project mini-app in the worktree that holds `cwd`, so that an agent in a
// worktree runs its own copy; null when `cwd` is in the project's own checkout.
export const folderOf = (app: MiniApp, cwd: string) => {
  if (app.scope === "user" || app.projectPath === null) return null
  const workspace = app.projectPath.endsWith(".code-workspace")
  const project = workspace ? dirname(app.projectPath) : app.projectPath
  const checkout = checkoutOf(cwd)
  if (checkout === project) return null
  const copy = join(checkout, relative(project, app.id))
  // A workspace's folders are other repositories than the one holding its mini-apps.
  return workspace && !existsSync(copy) ? null : copy
}

// Resolves the name of a mini-app, which is its folder's name, to the app and the folder to run it from.
export const resolveApp = (name: string, cwd: string) =>
  Effect.gen(function* () {
    const { client } = yield* Server
    const { apps } = yield* client["miniApp.list"]({ folder: cwd }).pipe(
      Effect.catchTag("RpcClientError", Effect.die),
    )
    const matches = apps.filter((app) => basename(app.id) === name)
    const app = matches.find((candidate) => candidate.scope === "project") ?? matches[0]
    if (app === undefined) {
      return yield* new CommandFailed({
        reason: "appNotFound",
        message: `No mini-app is named ${name}: \`ivin app list\` lists them.`,
      })
    }
    const folder = folderOf(app, cwd)
    if (folder !== null && !existsSync(folder)) {
      return yield* new CommandFailed({
        reason: "appNotFound",
        message: `${checkoutOf(cwd)} has no copy of mini-app ${name}: it is not committed there.`,
      })
    }
    // The list holds only the runs of `cwd`'s project: a tab's run of a user mini-app is its own.
    const projectPath = app.runs.find((run) => run.projectPath !== null)?.projectPath
    return {
      app,
      ref: { appId: app.id, folder: folder ?? app.id, ...(projectPath != null && { projectPath }) },
      isWorktreeCopy: folder !== null,
    }
  })

export const notTrusted = (name: string, isWorktreeCopy: boolean) =>
  new CommandFailed({
    reason: "notTrusted",
    message: isWorktreeCopy
      ? `This copy of mini-app ${name} differs from the version the user trusted: the user runs it in edit mode from this session in ivin.`
      : `Mini-app ${name} is not trusted: the user must trust it in ivin, from its mini-apps page, then run the command again.`,
  })
