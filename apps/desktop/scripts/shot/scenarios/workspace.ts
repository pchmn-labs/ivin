import { execFileSync } from "node:child_process"
import { mkdirSync, realpathSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { makeTempDir } from "../../../e2e/launch-app.ts"
import { type Scenario, type Shot, openProject, mod } from "../app.ts"
import { gitEnv } from "../repo.ts"

const run = async (shot: Shot) => {
  const { app, window, sidebar, box, sheet, shoot } = shot
  await openProject(shot)
  const workspaceDir = realpathSync(makeTempDir("workspace"))
  const gitIn = (dir: string, ...args: string[]) =>
    execFileSync("git", args, { cwd: dir, env: gitEnv, encoding: "utf8" }).trim()
  const workspaceRepo = (name: string) => {
    const dir = join(workspaceDir, name)
    mkdirSync(join(dir, "src"), { recursive: true })
    writeFileSync(join(dir, "src/index.ts"), "export {}\n")
    gitIn(dir, "init", "--quiet", "-b", "main")
    gitIn(dir, "add", ".")
    gitIn(dir, "commit", "--quiet", "-m", "first")
    gitIn(workspaceDir, "init", "--quiet", "--bare", `${dir}.origin.git`)
    gitIn(dir, "remote", "add", "origin", `${dir}.origin.git`)
    gitIn(dir, "push", "--quiet", "origin", "main")
    gitIn(dir, "remote", "set-head", "origin", "main")
    return dir
  }
  const apiDir = workspaceRepo("api")
  workspaceRepo("web")
  const workspaceFile = join(workspaceDir, "shop.code-workspace")
  writeFileSync(workspaceFile, JSON.stringify({ folders: [{ path: "api" }, { path: "web" }] }))
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
  }, workspaceFile)
  await window.getByRole("button", { name: "my-project, switch project" }).click()
  await window.getByRole("menuitem", { name: "Open folder…" }).click()
  await window.getByRole("dialog").getByRole("button", { name: "Trust", exact: true }).waitFor()
  await shoot("trust-workspace")
  await window.getByRole("dialog").getByRole("button", { name: "Trust", exact: true }).click()
  await window.getByTestId("project-name").getByText("shop").waitFor()
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  // The folder also holds the origins, which Files must not show before the first message.
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "web" }).waitFor()
  await shoot("files-workspace-before-first-message")
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: "New worktrees" }).waitFor()
  await shoot("working-folder-workspace")
  await window.keyboard.press("Escape")
  await box.click()
  await window.keyboard.type("#")
  await sheet.getByRole("option", { name: /^#21/ }).waitFor()
  await shoot("reference-menu-workspace")
  await sheet.getByRole("button", { name: "All repositories" }).click()
  await sheet.getByRole("checkbox", { name: "web" }).click()
  await sheet.getByRole("option", { name: /^#21/ }).waitFor({ state: "detached" })
  await sheet.getByRole("checkbox", { name: "api" }).hover()
  await shoot("reference-menu-workspace-repositories")
  await sheet.getByRole("button", { name: "api", exact: true }).click()
  await sheet.getByRole("option").first().click()
  await shoot("reference-picked-workspace")
  await window.keyboard.press(`${mod}+A`)
  await window.keyboard.press("Backspace")
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: "api", exact: true }).click()
  await window.getByRole("option", { name: "Current checkout" }).waitFor()
  await shoot("working-folder-workspace-project")
  await window.keyboard.press("Escape")
  // Before its first message the session reads the checkouts.
  const webDir = join(workspaceDir, "web")
  writeFileSync(join(apiDir, "src/orders.ts"), "export const orders = []\n")
  gitIn(apiDir, "add", ".")
  gitIn(apiDir, "commit", "--quiet", "-m", "orders")
  writeFileSync(join(apiDir, "src/index.ts"), "export * from './orders.ts'\n")
  writeFileSync(join(webDir, "src/index.ts"), "export const page = 'orders'\n")
  writeFileSync(join(webDir, "src/status.ts"), "export const status = 'paid'\n")
  await sidebar.getByRole("tab", { name: /^Changes/ }).click()
  await sidebar.getByRole("button", { name: /^web \d/ }).waitFor()
  await shoot("changes-workspace")
  await sidebar.getByRole("button", { name: /^web \d/ }).click()
  await shoot("changes-workspace-filtered")
}

export const workspace: Scenario = { name: "workspace", run }
