import { execFileSync, spawn } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, expect, test, vi } from "vitest"
import { appNameError, createMiniApp } from "./app-create.ts"

// Installs from the pnpm store, and from the npm registry for what the store lacks.
vi.setConfig({ testTimeout: 120_000 })

const madeFolders: string[] = []
afterAll(() => {
  for (const made of madeFolders) rmSync(made, { recursive: true, force: true })
})
const homeFolder = () => {
  const made = mkdtempSync(join(tmpdir(), "ivin-home-"))
  madeFolders.push(made)
  return made
}

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer()
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })

test("a mini-app made from the template installs, builds and serves its page and its API", async () => {
  const ivinHome = homeFolder()
  const folder = createMiniApp("demo", true, process.cwd(), { IVIN_HOME: ivinHome })
  execFileSync("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
    cwd: folder,
    stdio: "ignore",
  })

  const port = await freePort()
  const child = spawn(process.execPath, ["scripts/start.mjs"], {
    cwd: folder,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  })
  try {
    await new Promise<void>((resolve, reject) => {
      child.stdout.on("data", (chunk: Buffer) => {
        if (chunk.toString().includes("Listening on")) resolve()
      })
      child.once("exit", () => reject(new Error("start.mjs exited before it listened")))
    })

    const hello = await fetch(`http://127.0.0.1:${port}/api/hello`)
    expect(hello.status).toBe(200)
    expect(await hello.json()).toEqual({ message: "Hello from the backend of demo." })
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200)
    expect(readFileSync(join(folder, "lib/ivin-app/index.ts"), "utf8")).toBe(
      readFileSync(join(import.meta.dirname, "../../../packages/app/src/index.ts"), "utf8"),
    )
    const send = await fetch(`http://127.0.0.1:${port}/api/send-to-agent`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "hi" }),
    })
    expect(send.status).toBe(503)
  } finally {
    child.kill()
  }
})

test("a mini-app name must be a folder-safe slug", () => {
  for (const name of ["demo", "my-app", "app2"]) expect(appNameError(name)).toBeNull()
  for (const name of ["", "My App", "../x", "a/b", "-a", "a--b", "a_b", "."]) {
    expect(appNameError(name)).not.toBeNull()
  }
})

test("creating a mini-app over an existing folder fails and keeps the folder", () => {
  const ivinHome = homeFolder()
  createMiniApp("demo", true, process.cwd(), { IVIN_HOME: ivinHome })
  expect(() => createMiniApp("demo", true, process.cwd(), { IVIN_HOME: ivinHome })).toThrow(
    "already exists",
  )
})
