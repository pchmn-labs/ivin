import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { Page } from "@playwright/test"
import { type Scenario, type Shot, askHowManyFiles, openProject, openSettings } from "../app.ts"

const THEMES = ["forest", "graphite", "gruvbox", "catppuccin", "ayu", "terracotta"] as const
const SCHEMES = ["dark", "light"] as const
const SURFACES = ["flat", "relief"] as const

// Draws its page with the tokens ivin sends, tinted by its accent.
const SERVER = `import { createServer } from "node:http"
import { connect } from "node:net"
import { createInterface } from "node:readline"
let theme = null
const pages = new Set()
const socket = connect(process.env.IVIN_APP_SOCKET)
socket.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "hello", params: { token: process.env.IVIN_APP_TOKEN } }) + "\\n")
createInterface({ input: socket }).on("line", (line) => {
  const message = JSON.parse(line)
  if (message.method !== "theme.changed") return
  theme = message.params
  for (const page of pages) page.write("data: " + JSON.stringify(theme) + "\\n\\n")
})
const PAGE = \`<!doctype html><meta charset="utf-8"><style>
body { margin: 0; padding: 24px; font: 13px/20px system-ui; background: var(--iv-bg); color: var(--iv-text) }
p { color: var(--iv-text-muted) } small { color: var(--iv-text-faint) }
div { margin: 16px 0; padding: 16px; border: 1px solid var(--iv-border-strong); border-radius: 8px; background: var(--iv-bg-raised); box-shadow: var(--iv-depth-surface) }
button { padding: 6px 12px; border: 0; border-radius: 6px; background: var(--iv-accent); color: var(--iv-accent-contrast); box-shadow: var(--iv-depth-primary) }
</style><h2>Cluster pods</h2><div>api-7c9f4d-xk2lp<p>Running, 2 restarts</p><small>started 3 h ago</small></div><button>Restart</button>
<script>new EventSource("/theme").onmessage = ({ data }) => {
  const { tokens, surface, colorScheme } = JSON.parse(data)
  document.title = [surface, colorScheme, tokens["--iv-accent"]].join(" ")
  for (const [name, value] of Object.entries(tokens)) document.documentElement.style.setProperty(name, value)
}</script>\`
createServer((request, response) => {
  if (request.url !== "/theme") return response.setHeader("content-type", "text/html").end(PAGE)
  response.setHeader("content-type", "text/event-stream")
  if (theme) response.write("data: " + JSON.stringify(theme) + "\\n\\n")
  pages.add(response)
  request.on("close", () => pages.delete(response))
}).listen(Number(process.env.PORT), "127.0.0.1")
`

const pageTitles = (app: Shot["app"]) =>
  app.evaluate(({ webContents }) => webContents.getAllWebContents().map((page) => page.getTitle()))

// One image of all the captures, in rows of `columns`.
const sheetOf = (window: Page, pngs: ReadonlyArray<Buffer>, columns: number) =>
  window
    .evaluate(
      async ({ sources, columns }) => {
        const images = await Promise.all(
          sources.map(async (source) => {
            const image = new Image()
            image.src = `data:image/png;base64,${source}`
            await image.decode()
            return image
          }),
        )
        const { naturalWidth: width, naturalHeight: height } = images[0]!
        const canvas = document.createElement("canvas")
        canvas.width = width * columns
        canvas.height = height * Math.ceil(images.length / columns)
        const context = canvas.getContext("2d")!
        images.forEach((image, i) =>
          context.drawImage(image, (i % columns) * width, Math.floor(i / columns) * height),
        )
        return canvas.toDataURL("image/png").split(",")[1]!
      },
      { sources: pngs.map((png) => png.toString("base64")), columns },
    )
    .then((sheet) => Buffer.from(sheet, "base64"))

const run = async (shot: Shot) => {
  const { app, window, repo, sidebar, shoot, saveImage } = shot
  const home = await app.evaluate(() => process.env.IVIN_HOME!)
  const appFolder = join(repo, ".ivin/apps/pods")
  mkdirSync(appFolder, { recursive: true })
  writeFileSync(
    join(appFolder, "app.json"),
    JSON.stringify({ name: "Cluster pods", start: "node server.mjs", accent: "hue-1" }),
  )
  writeFileSync(join(appFolder, "server.mjs"), SERVER)
  // Kept out of the diff, which shows total.ts.
  appendFileSync(join(repo, ".git/info/exclude"), ".ivin/apps/\n")
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1320, 780))
  await openProject(shot)
  // Playwright emulates a light scheme, which would hide the one the setting gives the window.
  await window.emulateMedia({ colorScheme: null })
  await askHowManyFiles(window)
  writeFileSync(
    join(repo, "src/orders/total.ts"),
    `import type { Order } from "./order.ts"

// Cents, so a sum of prices never drifts from the invoice.
export const total = (orders: ReadonlyArray<Order>): number =>
  orders.reduce((sum, { priceCents, quantity }) => sum + priceCents * quantity, 0)

export const isFree = (order: Order): boolean => order.priceCents === 0
`,
  )
  const card = window.getByRole("region", { name: "Open files" })
  const mod = process.platform === "darwin" ? "Meta" : "Control"
  await window.getByRole("textbox", { name: "Message" }).click()
  await window.keyboard.press(`${mod}+Shift+P`)
  await window.getByRole("combobox", { name: "Search sessions and commands" }).waitFor()
  await window.keyboard.type("Mini-apps")
  await window.keyboard.press("Enter")
  await window.getByText("Cluster pods").first().click()
  await window.getByRole("button", { name: "Trust this version" }).click()
  await window.getByText("Starting Cluster pods…").waitFor({ state: "detached" })
  const sessionTab = window.getByTestId("tab").filter({ hasText: "How many files" }).first()
  await sessionTab.click()
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "orders", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "total.test.ts", exact: true }).waitFor()
  await sidebar.getByRole("treeitem", { name: "total.ts", exact: true }).click()
  await card.getByRole("textbox", { name: "total.ts" }).waitFor()
  await sidebar.getByRole("tab", { name: /^Changes/ }).click()
  await sidebar.getByRole("button", { name: "View all changes" }).click()
  await window.locator(".iv-all-changes .cm-line").first().waitFor()
  await window.getByRole("button", { name: "Terminal", exact: true }).click()
  await window.locator(".xterm").click()
  const printed = join(home, "colours-printed")
  const script = join(home, "colours.sh")
  // A prompt of its own: the user's names them and their machine.
  writeFileSync(
    script,
    `clear
for i in 0 1 2 3 4 5 6 7; do printf "\\033[3\${i}mcolour $i \\033[9\${i}mbright $i\\033[0m\\n"; done
touch "${printed}"
PS1='$ ' exec sh
`,
  )
  await window.keyboard.type(`exec sh "${script}"\n`)
  while (!existsSync(printed)) await window.waitForTimeout(50)
  const tab = (name: string | RegExp) => window.getByRole("tab", { name }).last()
  for (const theme of THEMES) {
    const pngs: Buffer[] = []
    for (const scheme of SCHEMES)
      for (const surface of SURFACES) {
        // While the terminal is on screen, so its captures show it recoloured in place.
        writeFileSync(
          join(home, "settings.json"),
          JSON.stringify({
            window: { colorScheme: scheme, surface, darkTheme: theme, lightTheme: theme },
          }),
        )
        await window.waitForFunction(
          ([dark, surface, themed]) =>
            matchMedia("(prefers-color-scheme: dark)").matches === dark &&
            document.documentElement.dataset["surface"] === surface &&
            (document.getElementById("iv-themes")?.textContent ?? "").length > 0 === themed,
          [scheme === "dark", surface, theme !== "forest"] as const,
        )
        // The terminal draws on a canvas, so nothing in the page says when it has its new colours.
        await window.waitForTimeout(400)
        const capture = async () =>
          pngs.push(await window.screenshot({ animations: "disabled", scale: "css" }))
        await capture()
        await tab("total.ts").click()
        await capture()
        await tab(/^(All changes|Changes)/).click()
        await window.locator(".iv-all-changes .cm-line").first().waitFor()
        await capture()
        await tab("Cluster pods").click()
        const accent = await window.evaluate(() =>
          getComputedStyle(document.documentElement).getPropertyValue("--iv-project-hue-1").trim(),
        )
        const title = `${surface} ${scheme} ${accent}`
        while (!(await pageTitles(app)).includes(title)) await window.waitForTimeout(50)
        // A capture of the window leaves the page out; under a menu, the window draws a capture of it.
        await tab("Cluster pods").click({ button: "right" })
        await window.locator(".iv-web-page__capture").waitFor()
        await capture()
        await window.keyboard.press("Escape")
        await sessionTab.click()
        await tab(/^Terminal|sh$/).click()
        const sections = await openSettings(window)
        await sections.getByRole("button", { name: "Appearance" }).click()
        await window.getByRole("combobox", { name: "Dark theme" }).waitFor()
        await capture()
        await window.getByRole("button", { name: "Back to sessions" }).click()
      }
    saveImage(theme, await sheetOf(window, pngs, 5))
  }
  writeFileSync(
    join(home, "themes/mine.json"),
    JSON.stringify({ formatVersion: 1, name: "Mine", dark: { background: "black" } }),
  )
  writeFileSync(
    join(home, "settings.json"),
    JSON.stringify({ window: { colorScheme: "dark", darkTheme: "mine", lightTheme: "gone" } }),
  )
  await (await openSettings(window)).getByRole("button", { name: "Appearance" }).click()
  await window.getByText(/there is no .*gone\.json/).waitFor()
  await shoot("broken")
}

export const themes: Scenario = { name: "themes", run }
