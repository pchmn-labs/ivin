import { expect, test } from "@playwright/test"
import { execFile, spawn } from "node:child_process"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { launchPackagedApp, makeFakeClaudeBin, makeTempDir } from "./launch-app.ts"
import { sendMessage, startSession } from "./session-helpers.ts"

const runIvin = (userDataDir: string, args: string[]) =>
  new Promise<{ code: number; output: string }>((resolve) => {
    execFile(
      join(userDataDir, "bin", "ivin"),
      args,
      { env: { ...process.env, IVIN_SOCKET: join(userDataDir, ".ivin/run/ivin.sock") } },
      (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
    )
  })

const startMcp = (userDataDir: string, sessionId: string) => {
  const child = spawn(join(userDataDir, "bin", "ivin"), ["mcp"], {
    env: {
      ...process.env,
      IVIN_SOCKET: join(userDataDir, ".ivin/run/ivin.sock"),
      IVIN_SESSION_ID: sessionId,
    },
    stdio: ["pipe", "pipe", "pipe"],
  })
  const pending = new Map<number, (msg: Record<string, unknown>) => void>()
  let nextId = 1
  const rl = createInterface({ input: child.stdout })
  rl.on("line", (line) => {
    const parsed = JSON.parse(line) as Record<string, unknown>
    if (typeof parsed["id"] === "number") {
      const resolve = pending.get(parsed["id"])
      pending.delete(parsed["id"])
      resolve?.(parsed)
    }
  })
  const request = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Record<string, unknown>>((resolve) => {
      const id = nextId++
      pending.set(id, resolve)
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`)
    })
  return {
    request,
    close: () => {
      rl.close()
      child.kill()
    },
  }
}

test("the agent opens a web page in the session, gets site approval, fills a form, submits it, and is blocked on a denied host", async () => {
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8")
    if (req.url === "/other") {
      res.end("<html><head><title>Other</title></head><body><h1>Other host</h1></body></html>")
      return
    }
    res.end(`<!doctype html>
<html>
<head><title>Demo Form</title></head>
<body>
  <h1>Demo Form</h1>
  <form id="f">
    <label for="name">Name</label>
    <input id="name" name="name" type="text" />
    <button type="submit">Send</button>
  </form>
  <p id="out">Waiting</p>
  <script>
    console.log("form-ready")
    document.getElementById("f").addEventListener("submit", (e) => {
      e.preventDefault()
      document.getElementById("out").textContent = "Hello " + document.getElementById("name").value
    })
  </script>
</body>
</html>`)
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const port = (server.address() as AddressInfo).port
  const url1 = `http://127.0.0.1:${port}/`
  const url2 = `http://localhost:${port}/other`

  const userDataDir = makeTempDir("user-data")
  const app = await launchPackagedApp(userDataDir, { fakeClaudeBin: makeFakeClaudeBin() })
  let mcp: ReturnType<typeof startMcp> | null = null
  try {
    const window = await startSession(app)
    await sendMessage(window, "use browser")
    await expect(window.getByTestId("composer-session-status")).toHaveText("Working")
    const listed = await runIvin(userDataDir, ["session", "list", "--json"])
    expect(listed.code).toBe(0)
    const sessions = JSON.parse(listed.output) as Array<{ id: string }>
    const sessionId = sessions[0]!.id

    mcp = startMcp(userDataDir, sessionId)
    await mcp.request("initialize", { protocolVersion: "2025-06-18" })

    // Open page -> triggers site approval for 127.0.0.1
    const openPromise = mcp.request("tools/call", {
      name: "browser_new_page",
      arguments: { url: url1 },
    })
    await expect(window.getByText("Allow the agent on 127.0.0.1?")).toBeVisible()
    await window.getByRole("button", { name: "Allow for this session" }).click()
    const openResp = await openPromise
    const openText = (openResp["result"] as { content: Array<{ text: string }> }).content[0]!.text
    const opened = JSON.parse(openText) as { pageId: string; url: string; title: string }
    expect(opened.title).toBe("Demo Form")

    // Snapshot finds input and button refs
    const snapResp = await mcp.request("tools/call", {
      name: "browser_snapshot",
      arguments: { pageId: opened.pageId },
    })
    const snap = JSON.parse(
      (snapResp["result"] as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { snapshot: string }
    const inputRef = snap.snapshot.match(/textbox \[(e\d+)\]/)?.[1]
    const buttonRef = snap.snapshot.match(/button \[(e\d+)\] "Send"/)?.[1]
    expect(inputRef).toBeTruthy()
    expect(buttonRef).toBeTruthy()

    // Type into input and click submit
    await mcp.request("tools/call", {
      name: "browser_type",
      arguments: { pageId: opened.pageId, ref: inputRef, text: "Ada" },
    })
    await mcp.request("tools/call", {
      name: "browser_click",
      arguments: { pageId: opened.pageId, ref: buttonRef },
    })

    // Read text confirms form submission
    const readResp = await mcp.request("tools/call", {
      name: "browser_read_text",
      arguments: { pageId: opened.pageId },
    })
    const read = JSON.parse(
      (readResp["result"] as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { text: string }
    expect(read.text).toContain("Hello Ada")

    // Console sees page log
    const consoleResp = await mcp.request("tools/call", {
      name: "browser_console",
      arguments: { pageId: opened.pageId },
    })
    const consoleData = JSON.parse(
      (consoleResp["result"] as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { messages: Array<{ text: string }> }
    expect(consoleData.messages.some((m) => m.text.includes("form-ready"))).toBe(true)

    // Screenshot returns an image
    const shotResp = await mcp.request("tools/call", {
      name: "browser_screenshot",
      arguments: { pageId: opened.pageId },
    })
    const shotPart = (
      shotResp["result"] as { content: Array<{ type: string; mimeType?: string; data?: string }> }
    ).content[0]!
    expect(shotPart.type).toBe("image")
    expect(shotPart.mimeType).toBe("image/png")
    expect((shotPart.data ?? "").length).toBeGreaterThan(100)

    // Navigating to a new host asks approval; denying leaves the page untouched
    const navPromise = mcp.request("tools/call", {
      name: "browser_navigate",
      arguments: { pageId: opened.pageId, url: url2 },
    })
    await expect(window.getByText("Allow the agent on localhost?")).toBeVisible()
    await window.getByRole("button", { name: "Deny" }).click()
    const navResp = await navPromise
    expect((navResp["result"] as { isError?: boolean }).isError).toBe(true)

    const evalResp = await mcp.request("tools/call", {
      name: "browser_evaluate",
      arguments: { pageId: opened.pageId, expression: "location.hostname" },
    })
    const evalData = JSON.parse(
      (evalResp["result"] as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { result: string }
    expect(evalData.result).toBe("127.0.0.1")
  } finally {
    mcp?.close()
    await app.close()
    server.close()
  }
})
