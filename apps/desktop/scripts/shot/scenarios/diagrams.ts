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

const dailyReport = {
  title: "The daily sales report",
  cards: [
    {
      id: "returns",
      title: "Returns archive",
      icon: "archive",
      lines: [
        { text: "Parcel", category: "parcels" },
        { text: "Refund", category: "refunds" },
      ],
    },
    {
      id: "shop",
      title: "ShopDB",
      icon: "database",
      lines: [
        { text: "Parcel", category: "parcels" },
        { text: "Refund", category: "refunds" },
        { text: "Coupon", category: "coupons" },
      ],
    },
    {
      id: "report",
      title: "Daily report",
      main: true,
      steps: ["groups by country", "adds up the totals", "rounds the prices", "flags the gaps"],
    },
    { id: "sales", title: "daily_sales", icon: "table", text: "one row per country and day" },
    { id: "refunds", title: "refund_totals", icon: "table", text: "one row per product" },
  ],
  links: [
    { from: "returns", to: "report" },
    { from: "shop", to: "report" },
    { from: "report", to: "sales" },
    { from: "report", to: "refunds" },
  ],
}

const payment = {
  title: "Paying for a basket",
  cards: [
    { id: "page", title: "Checkout page", icon: "browser", text: "lists the basket" },
    { id: "app", title: "Shop app", icon: "app", text: "works out the price and the delivery" },
    {
      id: "payment",
      title: "Payment service",
      main: true,
      steps: ["reserves the amount", "emails the receipt"],
    },
    { id: "ledger", title: "Ledger", icon: "database", text: "every payment made" },
    { id: "risk", title: "Risk score", icon: "model", text: "rates each order" },
  ],
  links: [
    { from: "page", to: "app", label: "basket" },
    { from: "app", to: "page", label: "receipt" },
    { from: "app", to: "payment", label: "asks to pay" },
    { from: "payment", to: "app", label: "confirms the payment" },
    { from: "app", to: "payment", label: "order cancelled: refunds it", dashed: true },
    { from: "payment", to: "ledger", label: "writes" },
    { from: "payment", to: "risk", label: "checks" },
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

  saveImage("agent-picture", picture(await showVisual(session, dailyReport)))
  await diagrams.nth(0).hover()
  await shoot("cards")
  saveImage("agent-picture-links", picture(await showVisual(session, payment)))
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
