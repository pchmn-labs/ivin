import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { type Scenario, type Shot, openProject } from "../app.ts"

const SERVER = `import { createServer } from "node:http"
createServer((_, res) => {
  res.setHeader("content-type", "text/html; charset=utf-8")
  res.end("<body style='font: 14px system-ui; padding: 24px'><h2>Cluster pods</h2><p>api-7c9f4d-xk2lp · Running</p><p>worker-5b8d7-zz9tq · CrashLoopBackOff</p></body>")
}).listen(Number(process.env.PORT), "127.0.0.1")
`

const writeApp = (repo: string, dir: string, manifest: object, files: Record<string, string>) => {
  const folder = join(repo, ".ivin", "apps", dir)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "app.json"), JSON.stringify(manifest, null, 2))
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text)
}

const run = async (shot: Shot) => {
  const { window, repo, shoot } = shot
  writeApp(
    repo,
    "pods",
    {
      name: "Cluster pods",
      icon: "hard-drives",
      description: "The staging cluster's pods, their restarts and their last logs.",
      start: "node server.mjs",
      permissions: ["composer.propose"],
    },
    { "server.mjs": SERVER },
  )
  writeApp(
    repo,
    "deploys",
    {
      name: "Deploy log",
      description: "Every deploy of the last week, from the CI's API.",
      start: "node -e \"console.error('TypeError: token is undefined'); process.exit(1)\"",
    },
    {},
  )
  await openProject(shot)
  const modKey = process.platform === "darwin" ? "Meta" : "Control"
  await window.getByRole("textbox", { name: "Message" }).click()
  await window.keyboard.press(`${modKey}+Shift+P`)
  await window.getByRole("combobox", { name: "Search sessions and commands" }).waitFor()
  await window.keyboard.type("Mini-apps")
  await window.keyboard.press("Enter")
  await window.getByText("Deploy log").waitFor()
  await shoot("list")
  await window.getByText("Cluster pods").first().click()
  await window.getByRole("button", { name: "Trust this version" }).waitFor()
  await shoot("trust")
  await window.getByRole("button", { name: "Trust this version" }).click()
  await window.getByRole("button", { name: "Trust this version" }).waitFor({ state: "detached" })
  await window.getByText("Starting Cluster pods…").waitFor({ state: "detached" })
  // The page paints in a view of its own, which the window cannot watch.
  await window.waitForTimeout(800)
  // A capture of the window leaves the page out; under a menu, the window draws a capture of it.
  await window.getByRole("tab", { name: "Cluster pods" }).click({ button: "right" })
  await window.locator(".iv-web-page__capture").waitFor()
  await shoot("running")
  await window.keyboard.press("Escape")
  await window.getByRole("tab", { name: "Mini-apps" }).click()
  await window.getByText("Deploy log").click()
  await window.getByRole("button", { name: "Trust this version" }).click()
  await window
    .getByText(/was restarted 3 times/)
    .first()
    .waitFor({ timeout: 30_000 })
  await shoot("failed")
  await window.getByRole("tab", { name: "Mini-apps" }).click()
  await window.getByText(/Failed after/).waitFor()
  await shoot("list-failed")
}

export const miniApps: Scenario = { name: "mini-apps", run }
