import { expect, test } from "@playwright/test"
import { spawn } from "node:child_process"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { launchPackagedApp, makeFakeClaudeBin, makeTempDir } from "./launch-app.ts"
import { sendMessage, startSession } from "./session-helpers.ts"

type Content = { readonly type: string; readonly text?: string; readonly data?: string }

const showVisual = (userDataDir: string, sessionId: string, args: object) =>
  new Promise<ReadonlyArray<Content>>((resolve, reject) => {
    const child = spawn(join(userDataDir, "bin", "ivin"), ["mcp"], {
      env: {
        ...process.env,
        IVIN_SOCKET: join(userDataDir, ".ivin/run/ivin.sock"),
        IVIN_SESSION_ID: sessionId,
      },
    })
    child.on("error", reject)
    createInterface({ input: child.stdout }).once("line", (line) => {
      child.stdin.end()
      resolve((JSON.parse(line) as { result: { content: Content[] } }).result.content)
    })
    const params = { name: "show_visual", arguments: args }
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params })}\n`,
    )
  })

const hostile = (url: string) => `
<style>@import "${url}/import.css"; @font-face { font-family: F; src: url(${url}/f.woff2) }
p { font-family: F; background: url(${url}/background.png) } a, button { position: fixed; inset: 0; width: 100% }</style>
<link rel="stylesheet" href="${url}/link.css"><link rel="preconnect" href="${url}">
<meta http-equiv="refresh" content="0;url=${url}/refresh">
<script src="${url}/script.js"></script><script>fetch("${url}/fetch"); document.body.textContent = "ran"</script>
<img src="${url}/image.png" onerror="location = '${url}/error'"><iframe src="${url}/frame"></iframe>
<svg width="10" height="10"><image href="${url}/svg.png"/></svg>
<p>Still here</p><form action="${url}/form"><button>Send</button></form><a href="${url}/a">Link</a>`

test("a drawing cannot run, load, send or navigate in the transcript, in its picture or in its exported file", async () => {
  const requests: string[] = []
  const server = createServer((req, res) => {
    requests.push(req.url!)
    res.end("reached")
  })
  server.on("connection", () => requests.push("connection"))
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const html = hostile(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)

  const userDataDir = makeTempDir("user-data")
  const app = await launchPackagedApp(userDataDir, { fakeClaudeBin: makeFakeClaudeBin() })
  try {
    const window = await startSession(app)
    await sendMessage(window, "run: echo SESSION_ID=$IVIN_SESSION_ID")
    const answer = window.getByTestId("turn-step").filter({ hasText: /SESSION_ID=\S+/ })
    await expect(answer).toBeVisible()
    const sessionId = (await answer.textContent())!.match(/SESSION_ID=(\S+)/)![1]!
    const appUrl = window.url()

    const shown = await showVisual(userDataDir, sessionId, { title: "Hostile", html })
    expect(shown.find(({ type }) => type === "image")?.data).toMatch(/^iVBOR/)
    const text = window.frameLocator("iframe[title=Hostile]").getByText("Still here")
    await expect(text).toBeVisible()
    const box = (await window.getByTestId("drawing").boundingBox())!
    await window.mouse.click(box.x + box.width / 2, box.y + box.height / 2)

    const [exported] = await showVisual(userDataDir, sessionId, {
      title: "Hostile",
      html,
      export: true,
    })
    const file = /\S+hostile\.html/.exec(exported!.text!)![0]
    const page = await app.evaluate(async ({ BrowserWindow }, path) => {
      const plain = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
      await plain.loadFile(path)
      for (const type of ["mouseDown", "mouseUp"] as const)
        plain.webContents.sendInputEvent({ type, x: 100, y: 100, button: "left", clickCount: 1 })
      await new Promise((resolve) => setTimeout(resolve, 1000))
      const words = (await plain.webContents.executeJavaScript("document.body.innerText")) as string
      const at = plain.webContents.getURL()
      plain.destroy()
      return { words, at }
    }, file)
    expect(page.at).toMatch(/^file:.*hostile\.html$/)
    expect(page.words).toContain("Still here")

    await expect(text).toBeVisible()
    expect(window.url()).toBe(appUrl)
    expect(requests).toEqual([])
  } finally {
    await app.close()
    server.close()
  }
})
