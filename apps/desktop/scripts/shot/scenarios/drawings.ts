import { execFileSync, spawn } from "node:child_process"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { type Scenario, type Shot, askHowManyFiles, desktopDir, openProject } from "../app.ts"

const cli = join(desktopDir, "../cli/dist/ivin.js")

const card = "background:var(--bg-raised);border:1px solid var(--border);border-radius:12px"

const diagram = `<style>
  .d { display: grid; grid-template-columns: 1fr 56px 1.2fr 56px 1fr; align-items: center }
  .d .col { display: grid; gap: 16px }
  .d .card { ${card}; padding: 14px 16px }
  .d small { display: block; color: var(--text-muted) }
  .d .main { background: var(--accent); color: var(--accent-contrast); border: 0; padding: 20px }
  .d .main ol { margin: 8px 0 0; padding-left: 18px }
  .d path { fill: none; stroke: var(--accent); stroke-width: 1.5; marker-end: url(#tip) }
  @media (max-width: 600px) {
    .d { grid-template-columns: 1fr } .d > svg { transform: rotate(90deg); justify-self: center }
  }
</style>
<div class="d">
  <div class="col">
    <div class="card"><b>Returns archive</b><small>parcels and refunds</small></div>
    <div class="card"><b>ShopDB</b><small>orders, coupons, stock</small></div>
  </div>
  <svg viewBox="0 0 56 90" width="56"><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L8 4L0 8Z" style="fill:var(--accent);stroke:none"/></marker>
    <path d="M4 12C30 12 26 40 50 42"/><path d="M4 78C30 78 26 50 50 48"/></svg>
  <div class="card main"><b>Daily report</b><ol><li>groups by country</li><li>adds up the totals</li><li>flags the gaps</li></ol></div>
  <svg viewBox="0 0 56 90" width="56"><path d="M4 42C30 40 26 12 50 12"/><path d="M4 48C30 50 26 78 50 78"/></svg>
  <div class="col">
    <div class="card"><b>daily_sales</b><small>one row per country and day</small></div>
    <div class="card"><b>refund_totals</b><small>one row per product</small></div>
  </div>
</div>`

const timeline = `<style>
  .t { display: grid; grid-template-columns: repeat(4, 1fr); margin: 0; padding: 0; list-style: none }
  .t li { padding: 18px 12px 0 0; border-top: 2px solid var(--border); position: relative }
  .t li::before { content: ""; position: absolute; top: -7px; width: 12px; height: 12px; border-radius: 50%; background: var(--accent) }
  .t small { display: block; color: var(--text-muted) }
</style>
<ol class="t" style="margin-top:8px"><li><b>Mon</b><small>order placed</small></li><li><b>Tue</b><small>packed in Lyon</small></li><li><b>Wed</b><small>on the road</small></li><li><b>Thu</b><small>at the door</small></li></ol>`

const BARS = { Mon: 42, Tue: 58, Wed: 51, Thu: 77, Fri: 96, Sat: 88 }
const chart = `<style>
  .c { display: flex; gap: 14px; height: 190px; align-items: flex-end }
  .c div { flex: 1; text-align: center; color: var(--text-muted) }
  .c i { display: block; margin: 4px 0; border-radius: 4px 4px 0 0; background: var(--blue) }
</style>
<b>Baskets paid per day</b><div class="c">${Object.entries(BARS)
  .map(([day, n]) => `<div>${n}<i style="height:${n * 1.4}px"></i>${day}</div>`)
  .join("")}</div>`

const mockUp = `<style>
  body { background: #f6f4fb; color: #241a47; padding: 24px }
  .m { max-width: 420px; margin: auto; background: #fff; border-radius: 16px; padding: 20px; box-shadow: 0 6px 24px #241a4722 }
  .m p { display: flex; justify-content: space-between; margin: 10px 0 }
  .m button { width: 100%; padding: 12px; border: 0; border-radius: 10px; background: #5b35d5; color: #fff; font: inherit; font-weight: 600 }
</style>
<form class="m"><b style="font-size:18px">Your basket</b><p><span>Tea pot</span><span>€32</span></p><p><span>Two cups</span><span>€18</span></p><p><b>Total</b><b>€50</b></p><button>Pay €50</button></form>`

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
  const shown = window.getByTestId("drawing")
  const picture = (content: ReadonlyArray<Content>) =>
    Buffer.from(content.find(({ type }) => type === "image")!.data!, "base64")

  const show = async (name: string, title: string, html: string) => {
    saveImage(`agent-${name}`, picture(await showVisual(session, { title, html })))
    await window.frameLocator(`iframe[title="${title}"]`).locator("b").first().waitFor()
  }
  await show("diagram", "The daily sales report", diagram)
  await show("timeline", "A parcel's week", timeline)
  await shown.nth(0).hover()
  await shoot("diagram-and-timeline")
  await show("chart", "Baskets paid per day", chart)
  await show("mock-up", "The basket screen, in the shop's colours", mockUp)
  await shoot("chart-and-mock-up")
  await resize(660, 900)
  await shown.nth(0).scrollIntoViewIfNeeded()
  await shoot("narrow")
}

export const drawings: Scenario = { name: "drawings", run }
