import { execFileSync, spawn } from "node:child_process"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { DatabaseSync } from "node:sqlite"
import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject } from "../app.ts"

const SITE = `<!doctype html><title>Northwind Mail</title>
<body style="font:14px system-ui;margin:0;background:#fff;color:#1d1d1f">
<header style="display:flex;gap:12px;align-items:center;padding:14px 20px;border-bottom:1px solid #e5e5e5">
<strong>Northwind Mail</strong>
<input aria-label="Search mail" placeholder="Search mail" style="flex:1;max-width:360px;padding:7px 10px;border:1px solid #ccc;border-radius:6px">
<button style="padding:7px 14px;border-radius:6px;border:0;background:#1a73e8;color:#fff">Compose</button>
</header>
<main style="padding:8px 20px">
<p style="padding:10px 0;border-bottom:1px solid #eee"><b>Ana</b> · Invoice for March</p>
<p style="padding:10px 0;border-bottom:1px solid #eee"><b>Build bot</b> · Nightly passed</p>
<p style="padding:10px 0;border-bottom:1px solid #eee"><b>Léa</b> · Lunch on Friday?</p>
</main></body>`

const startMcp = (userData: string, ivinHome: string, sessionId: string) => {
  const child = spawn(join(userData, "bin", "ivin"), ["mcp"], {
    env: {
      ...process.env,
      IVIN_SOCKET: join(ivinHome, "run/ivin.sock"),
      IVIN_SESSION_ID: sessionId,
    },
    stdio: ["pipe", "pipe", "inherit"],
  })
  const pending = new Map<number, (message: Record<string, unknown>) => void>()
  let nextId = 1
  const lines = createInterface({ input: child.stdout })
  lines.on("line", (line) => {
    const parsed = JSON.parse(line) as Record<string, unknown>
    if (typeof parsed["id"] === "number") pending.get(parsed["id"])?.(parsed)
  })
  const call = async (name: string, args: Record<string, unknown>) => {
    const id = nextId++
    const reply = await new Promise<Record<string, unknown>>((resolve) => {
      pending.set(id, resolve)
      const request = {
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name, arguments: args },
      }
      child.stdin.write(`${JSON.stringify(request)}\n`)
    })
    const text = (reply["result"] as { content: Array<{ text?: string }> }).content[0]?.text ?? ""
    return text
  }
  const initialize = () =>
    new Promise<void>((resolve) => {
      pending.set(0, () => resolve())
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } })}\n`,
      )
    })
  return { initialize, call, close: () => child.kill() }
}

// The page and the overlay are views of their own, which a capture of the window leaves out.
const composite = async (shot: Shot, name: string) => {
  const { app, window } = shot
  const base = (await window.screenshot()).toString("base64")
  const layers = await app.evaluate(async ({ BrowserWindow, webContents }) => {
    const main = BrowserWindow.getAllWindows()[0]!
    const views = main.contentView.children.filter((view) => view.getVisible())
    const all = webContents.getAllWebContents()
    const result: Array<{ x: number; y: number; width: number; height: number; image: string }> = []
    for (const view of views) {
      const contents = all.find(
        (c) => (view as { webContents?: Electron.WebContents }).webContents === c,
      )
      if (contents === undefined) continue
      const image = await contents.capturePage()
      result.push({ ...view.getBounds(), image: image.toDataURL() })
    }
    return result
  })
  const png = await window.evaluate(
    async ({ base, layers }) => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve) => {
          const image = new Image()
          image.onload = () => resolve(image)
          image.src = src
        })
      const back = await load(`data:image/png;base64,${base}`)
      const scale = back.naturalWidth / innerWidth
      const canvas = document.createElement("canvas")
      canvas.width = back.naturalWidth
      canvas.height = back.naturalHeight
      const context = canvas.getContext("2d")!
      context.drawImage(back, 0, 0)
      for (const layer of layers) {
        const image = await load(layer.image)
        context.drawImage(
          image,
          layer.x * scale,
          layer.y * scale,
          layer.width * scale,
          layer.height * scale,
        )
      }
      return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
    },
    { base, layers },
  )
  shot.saveImage(name, Buffer.from(png, "base64"))
}

const run = async (shot: Shot) => {
  const { app, window } = shot
  await openProject(shot)
  await sendMessage(window, "Does the orders folder type check?")
  await window.getByText("Approval needed").waitFor()
  await window.getByRole("radio", { name: "Allow", exact: true }).focus()
  await window.keyboard.press("Enter")
  await window
    .getByTestId("transcript")
    .getByText("The orders folder type checks with no error.")
    .waitFor()
  const site = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
    response.end(SITE)
  })
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done))
  const { port } = site.address() as AddressInfo
  const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath("userData"))
  const database = new DatabaseSync(join(userData, "ivin.db"), { readOnly: true })
  const { id } = database.prepare("SELECT id FROM sessions LIMIT 1").get() as { id: string }
  database.close()
  const ivinHome = await app.evaluate(() => process.env["IVIN_HOME"]!)
  execFileSync(
    join(userData, "bin", "ivin"),
    ["settings", "set", "browser.allowedSites", '[{"host":"127.0.0.1"}]'],
    {
      env: { ...process.env, IVIN_SOCKET: join(ivinHome, "run/ivin.sock") },
      stdio: "inherit",
    },
  )
  const mcp = startMcp(userData, ivinHome, id)
  try {
    await mcp.initialize()
    const opening = mcp.call("browser_new_page", { url: `http://127.0.0.1:${port}/inbox` })
    const { pageId } = JSON.parse(await opening) as { pageId: string }
    await window.waitForTimeout(1500)
    const snapshot = JSON.parse(await mcp.call("browser_snapshot", { pageId })) as {
      snapshot: string
    }
    const search = snapshot.snapshot.match(/textbox \[(e\d+)\]/)![1]
    const compose = snapshot.snapshot.match(/button \[(e\d+)\] "Compose"/)![1]
    await window.waitForTimeout(1600)

    const typing = mcp.call("browser_type", { pageId, ref: search, text: "invoice march" })
    await window.waitForTimeout(800)
    await composite(shot, "type")
    await typing
    await window.waitForTimeout(400)
    const clicking = mcp.call("browser_click", { pageId, ref: compose })
    await window.waitForTimeout(800)
    await composite(shot, "click")
    await clicking
    await mcp.call("browser_screenshot", { pageId })
    await window.waitForTimeout(350)
    await composite(shot, "screenshot")
    await window.waitForTimeout(3000)
    await composite(shot, "after")
    // A second page takes the screen: the first one's tab carries the mark while the agent reads it.
    const sent = JSON.parse(
      await mcp.call("browser_new_page", { url: `http://127.0.0.1:${port}/sent` }),
    ) as { pageId: string }
    await window.waitForTimeout(800)
    const reading = mcp.call("browser_snapshot", { pageId })
    await window.getByRole("tab", { name: /Agent: Reading the page/ }).waitFor()
    // The row is narrow here: it scrolled to the new page's tab, past the first one's icon.
    await window.locator(".iv-sub-view-card__scroll").evaluate((row) => row.scrollTo({ left: 0 }))
    await shot.shoot("hidden-page-tab")
    await reading
    // The approval keeps the turn open: the page shows the agent long after its call, until the turn ends.
    const bar = window.getByTestId("web-page").getByRole("status")
    await sendMessage(window, "Does the orders folder type check?")
    await window.getByText("Approval needed").waitFor()
    await mcp.call("browser_snapshot", { pageId: sent.pageId })
    await bar.getByText("Reading the page").waitFor({ state: "detached" })
    await bar.getByText("Agent", { exact: true }).waitFor()
    await composite(shot, "between-calls")
    await window.getByRole("radio", { name: "Allow", exact: true }).focus()
    await window.keyboard.press("Enter")
    await bar.getByText("Agent", { exact: true }).waitFor({ state: "detached" })
    await composite(shot, "turn-ended")
  } finally {
    mcp.close()
    site.close()
  }
}

export const agentPage: Scenario = { name: "agent-page", run }
