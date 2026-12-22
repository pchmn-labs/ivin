import { execFileSync, spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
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

const install = (folder: string) =>
  execFileSync("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
    cwd: folder,
    stdio: "ignore",
  })

const serving = async <T>(folder: string, use: (url: string) => Promise<T>) => {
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
    return await use(`http://127.0.0.1:${port}`)
  } finally {
    child.kill()
  }
}

const repo = join(import.meta.dirname, "../../..")

test("a mini-app made from the template installs, type-checks, builds and serves its page and its API", async () => {
  const folder = await createMiniApp("demo", { user: true, bare: false }, process.cwd(), {
    IVIN_HOME: homeFolder(),
  })
  install(folder)
  execFileSync("pnpm", ["typecheck"], { cwd: folder, stdio: "pipe" })

  await serving(folder, async (url) => {
    const hello = await fetch(`${url}/api/hello`)
    expect(hello.status).toBe(200)
    expect(await hello.json()).toEqual({ message: "Hello from the backend of demo." })
    expect((await fetch(`${url}/`)).status).toBe(200)
    const send = await fetch(`${url}/api/send-to-agent`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "hi" }),
    })
    expect(send.status).toBe(503)
  })
  expect(readFileSync(join(folder, "lib/ivin-app/index.ts"), "utf8")).toBe(
    readFileSync(join(repo, "packages/app/src/index.ts"), "utf8"),
  )
  expect(readFileSync(join(folder, "lib/ivin-kit/index.ts"), "utf8")).toBe(
    readFileSync(join(repo, "packages/kit/src/index.ts"), "utf8"),
  )
  expect(existsSync(join(folder, "lib/ivin-kit/menu/menu.test.tsx"))).toBe(false)
})

test("a bare mini-app has neither the kit nor ivin's stylesheet, and still runs with @ivin/app", async () => {
  const folder = await createMiniApp("demo", { user: true, bare: true }, process.cwd(), {
    IVIN_HOME: homeFolder(),
  })
  install(folder)

  await serving(folder, async (url) => {
    expect((await fetch(`${url}/`)).status).toBe(200)
    expect(
      (
        await fetch(`${url}/api/send-to-agent`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: "hi" }),
        })
      ).status,
    ).toBe(503)
  })
  expect(existsSync(join(folder, "lib/ivin-kit"))).toBe(false)
  expect(readFileSync(join(folder, "package.json"), "utf8")).not.toContain("@ivin/kit")
  expect(readFileSync(join(folder, "src/styles.css"), "utf8")).not.toContain("--iv-")
  expect(existsSync(join(folder, "lib/ivin-app/index.ts"))).toBe(true)
})

test("a mini-app name must be a folder-safe slug", () => {
  for (const name of ["demo", "my-app", "app2"]) expect(appNameError(name)).toBeNull()
  for (const name of ["", "My App", "../x", "a/b", "-a", "a--b", "a_b", "."]) {
    expect(appNameError(name)).not.toBeNull()
  }
})

test("creating a mini-app over an existing folder fails and keeps the folder", async () => {
  const ivinHome = homeFolder()
  const options = { user: true, bare: false }
  await createMiniApp("demo", options, process.cwd(), { IVIN_HOME: ivinHome })
  await expect(
    createMiniApp("demo", options, process.cwd(), { IVIN_HOME: ivinHome }),
  ).rejects.toThrow("already exists")
})

test("a mini-app goes where ivin keeps the project's mini-apps, except in a git worktree, which keeps its own", async () => {
  const repo = homeFolder()
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" })
  git("init", "--quiet", "-b", "main")
  git(
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "--quiet",
    "--allow-empty",
    "-m",
    "first",
  )
  const worktree = join(homeFolder(), "feature")
  git("worktree", "add", "--quiet", "-b", "feature", worktree)
  const projectApps = join(homeFolder(), ".ivin", "apps")

  const fromCheckout = await createMiniApp(
    "one",
    { user: false, bare: true },
    repo,
    {},
    projectApps,
  )
  const fromWorktree = await createMiniApp(
    "two",
    { user: false, bare: true },
    worktree,
    {},
    projectApps,
  )

  expect(fromCheckout).toBe(join(projectApps, "one"))
  expect(realpathSync(fromWorktree)).toBe(join(realpathSync(worktree), ".ivin", "apps", "two"))
})
