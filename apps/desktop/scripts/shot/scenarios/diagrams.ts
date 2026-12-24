import { execFileSync, spawn } from "node:child_process"
import { join } from "node:path"
import { createInterface } from "node:readline"
import {
  type Scenario,
  type Shot,
  askHowManyFiles,
  desktopDir,
  openProject,
  openSettings,
} from "../app.ts"

const cli = join(desktopDir, "../cli/dist/ivin.js")

const importJob = {
  title: "The nightly import",
  cards: [
    {
      id: "cold",
      title: "Cold storage",
      icon: "archive",
      lines: [
        { text: "Order", category: "orders" },
        { text: "CustomerHistory", category: "customers" },
      ],
    },
    {
      id: "live",
      title: "OrdersDB",
      icon: "database",
      lines: [
        { text: "Order", category: "orders" },
        { text: "CustomerHistory", category: "customers" },
        { text: "PriceHistory", category: "prices" },
      ],
    },
    {
      id: "job",
      title: "Import job",
      main: true,
      steps: ["removes duplicates", "masks the secrets", "converts to rows", "finds the shop"],
    },
    { id: "events", title: "write_events", icon: "table", text: "changes, sign-ins, history" },
    { id: "calls", title: "api_call_events", icon: "table", text: "calls to the API" },
  ],
  links: [
    { from: "cold", to: "job" },
    { from: "live", to: "job" },
    { from: "job", to: "events" },
    { from: "job", to: "calls" },
  ],
}

const helpChat = {
  title: "A question in the help chat",
  cards: [
    { id: "browser", title: "Browser", icon: "browser", text: "shows the chat" },
    { id: "app", title: "Shop app", icon: "app", text: "checks the user, keeps nothing" },
    {
      id: "agent",
      title: "Agent service",
      main: true,
      steps: ["runs the agent", "keeps the conversations"],
    },
    { id: "catalog", title: "Catalog", icon: "database", text: "products and orders" },
    { id: "model", title: "Model", icon: "model", text: "writes the answers" },
  ],
  links: [
    { from: "browser", to: "app", label: "question" },
    { from: "app", to: "browser", label: "answer" },
    { from: "app", to: "agent", label: "sends the question" },
    { from: "agent", to: "app", label: "streams the answer" },
    { from: "app", to: "agent", label: "page reloaded: asks again", dashed: true },
    { from: "agent", to: "catalog", label: "reads" },
    { from: "agent", to: "model", label: "calls" },
  ],
}

type Content = { type: string; text?: string; data?: string }

const showVisual = (env: NodeJS.ProcessEnv, args: object) =>
  new Promise<ReadonlyArray<Content>>((resolve, reject) => {
    const child = spawn("node", [cli, "mcp"], { env })
    createInterface({ input: child.stdout }).once("line", (line) => {
      child.stdin.end()
      const { result } = JSON.parse(line) as { result: { content: Content[]; isError?: boolean } }
      if (result.isError === true) reject(new Error(result.content[0]?.text))
      else resolve(result.content)
    })
    child.on("error", reject)
    const params = { name: "show_visual", arguments: args }
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params })}\n`,
    )
  })

const run = async (shot: Shot) => {
  const { app, window, repo, shoot, saveImage } = shot
  const home = await app.evaluate(() => process.env["IVIN_HOME"] as string)
  const resize = (width: number, height: number) =>
    app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()[0]!.setSize(size.width, size.height),
      { width, height },
    )
  await resize(1320, 900)
  await openProject(shot)
  await window.emulateMedia({ colorScheme: null, reducedMotion: "no-preference" })
  await askHowManyFiles(window)
  const env = { ...process.env, IVIN_SOCKET: join(home, "run", "ivin.sock"), IVIN_SESSION_ID: "" }
  const sessionId = execFileSync("node", [cli, "session", "list", "--project", repo], {
    env,
    encoding: "utf8",
  }).split(" ")[0]!
  const session = { ...env, IVIN_SESSION_ID: sessionId }
  const diagrams = window.getByTestId("diagram")
  const picture = (content: ReadonlyArray<Content>) =>
    Buffer.from(content.find(({ type }) => type === "image")!.data!, "base64")

  saveImage("agent-picture", picture(await showVisual(session, importJob)))
  await diagrams.nth(0).hover()
  await shoot("cards")
  saveImage("agent-picture-chat", picture(await showVisual(session, helpChat)))
  await diagrams.nth(1).waitFor()
  await shoot("links")
  await resize(660, 900)
  await shoot("narrow")
  await resize(1320, 900)

  const sections = await openSettings(window)
  await sections.getByRole("button", { name: "Appearance" }).click()
  const theme = window.getByRole("combobox", { name: "Diagram theme" })
  await theme.click()
  await window.getByRole("option", { name: "Terracotta" }).click()
  await theme.scrollIntoViewIfNeeded()
  await shoot("project-theme")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await window.locator("[data-testid=diagram][data-own]").first().waitFor()
  await shoot("own-ground")
}

export const diagrams: Scenario = { name: "diagrams", run }
