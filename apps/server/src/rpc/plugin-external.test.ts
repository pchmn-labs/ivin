import { Effect, Fiber, Stream } from "effect"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import {
  packageJson,
  bundlePath,
  type Client,
  tempDir,
  withServer,
  writePlugin,
} from "./plugin-test-server.ts"
import { forkWatch } from "./test-waits.ts"
import { commitFiles, git, hello, prefixed, repository } from "./plugin-repository.ts"

vi.setConfig({ testTimeout: 60_000 })

const snapshot = (client: Client) =>
  client["plugin.externalPlugins"]().pipe(
    Stream.take(1),
    Stream.runCollect,
    Effect.map(([plugins]) => plugins?.[0] ?? null),
  )

const runningText = (home: string, client: Client) =>
  client["plugin.list"]().pipe(
    Stream.take(1),
    Stream.runCollect,
    Effect.map(([plugin]) => readFileSync(bundlePath(home, plugin), "utf8")),
  )

test("an installed plugin does not run until the user trusts it, then runs from ~/.ivin/external-plugins", async () => {
  const home = tempDir("home")
  const repo = repository({
    ...hello("v1"),
    "package.json": packageJson({
      id: "hello",
      name: "Hello",
      ui: "src/ui.tsx",
      agentInstructions: "Say hello.",
    }),
  })
  const commit = git(repo, "rev-parse", "HEAD")

  const result = await withServer(home, (client) =>
    Effect.gen(function* () {
      const installed = yield* client["plugin.install"]({ url: repo })
      const offered = yield* snapshot(client)
      const statusBefore = yield* client["plugin.status"]()
      yield* client["plugin.trustExternal"]({ id: "hello", hash: offered!.hash })
      return {
        installed,
        offered,
        statusBefore,
        status: yield* client["plugin.status"](),
        running: yield* runningText(home, client),
      }
    }),
  )

  expect(result.installed).toEqual({ id: "hello", name: "Hello", commit })
  expect(result.offered).toMatchObject({
    state: "new",
    source: { url: repo, path: null, ref: null, commit },
    agentInstructions: "Say hello.",
    files: expect.arrayContaining([{ path: "src/ui.tsx", status: "A" }]),
  })
  expect(result.statusBefore).toMatchObject([
    {
      id: "hello",
      source: "external",
      ui: "disabled",
      waitsForTrust: "new",
      installedFrom: { commit },
    },
  ])
  // The CLI prints the status to agents.
  expect(result.statusBefore[0]).not.toHaveProperty("agentInstructions")
  expect(result.status).toMatchObject([
    { id: "hello", source: "external", ui: "active", installedFrom: { url: repo, commit } },
  ])
  expect(result.running).toContain("v1")
  expect(readdirSync(join(home, "external-plugins")).toSorted()).toEqual([
    "hello",
    "hello.source.json",
  ])
  expect(existsSync(join(home, "external-plugins", "hello", ".git"))).toBe(false)
  expect(existsSync(join(home, "plugins", "hello"))).toBe(false)
})

test("--path installs a subfolder, even one named like a pattern, and --ref a tag; update moves to the branch's latest commit", async () => {
  const home = tempDir("home")
  const repo = repository({ "README.md": "top", ...prefixed("plugins/[hello]", hello("v1")) })
  git(repo, "tag", "v1")
  const tagged = git(repo, "rev-parse", "HEAD")
  const latest = commitFiles(repo, prefixed("plugins/[hello]", hello("v2")))

  const result = await withServer(home, (client) =>
    Effect.gen(function* () {
      const fromTag = yield* client["plugin.install"]({
        url: repo,
        path: "plugins/[hello]",
        ref: "v1",
      })
      const files = readdirSync(join(home, "external-plugins", "hello")).toSorted()
      yield* client["plugin.uninstall"]({ id: "hello" })
      yield* client["plugin.install"]({ url: repo, path: "/plugins/[hello]/", ref: "main" })
      const first = yield* snapshot(client)
      yield* client["plugin.trustExternal"]({ id: "hello", hash: first!.hash })
      const unchanged = yield* client["plugin.update"]({ id: "hello" })
      return { fromTag, files, first, unchanged }
    }),
  )

  expect(result.fromTag.commit).toBe(tagged)
  expect(result.files).toEqual(["package.json", "src"])
  expect(result.first?.source).toEqual({
    url: repo,
    path: "plugins/[hello]",
    ref: "main",
    commit: latest,
  })
  expect(result.unchanged).toEqual({ id: "hello", outcome: "unchanged", commit: latest })
})

test("after an update the trusted version keeps running until the new one is trusted; new permissions ask", async () => {
  const home = tempDir("home")
  const repo = repository(hello("v1"))

  const result = await withServer(home, (client) =>
    Effect.gen(function* () {
      yield* client["plugin.install"]({ url: repo, ref: "main" })
      const offered = yield* snapshot(client)
      yield* client["plugin.trustExternal"]({ id: "hello", hash: offered!.hash })
      const latest = commitFiles(repo, hello("v2", { fetch: ["example.com"] }))
      const update = yield* client["plugin.update"]({ id: "hello" })
      const changed = yield* snapshot(client)
      const runningBefore = yield* runningText(home, client)
      yield* client["plugin.trustExternal"]({ id: "hello", hash: changed!.hash })
      return {
        latest,
        update,
        changed,
        runningBefore,
        runningAfter: yield* runningText(home, client),
      }
    }),
  )

  expect(result.update).toEqual({ id: "hello", outcome: "updated", commit: result.latest })
  expect(result.changed).toMatchObject({
    state: "changed",
    permissionsChanged: true,
    files: expect.arrayContaining([{ path: "src/ui.tsx", status: "M" }]),
  })
  expect(result.changed?.diff).toContain('+export const activate = () => "v2"')
  expect(result.runningBefore).toContain("v1")
  expect(result.runningAfter).toContain("v2")
})

test("a plugin installed at a commit id has nothing to update", async () => {
  const home = tempDir("home")
  const repo = repository(hello("v1"))
  const pinned = git(repo, "rev-parse", "HEAD")
  commitFiles(repo, hello("v2"))

  const update = await withServer(home, (client) =>
    Effect.gen(function* () {
      yield* client["plugin.install"]({ url: repo, ref: pinned })
      return yield* client["plugin.update"]({ id: "hello" })
    }),
  )

  expect(update).toEqual({ id: "hello", outcome: "pinned", commit: pinned })
})

test("install fails with the reason, and leaves nothing behind", async () => {
  const home = tempDir("home")
  writePlugin(home, "mine", hello("mine"))
  const repo = repository({ "README.md": "no plugin", ...prefixed("sub", hello("v1")) })

  const failures = await withServer(home, (client) =>
    Effect.gen(function* () {
      const fail = (request: { url: string; path?: string; ref?: string }) =>
        client["plugin.install"](request).pipe(
          Effect.flip,
          Effect.map(({ problem, reason, gitOutput }) => ({ problem, reason, gitOutput })),
        )
      return {
        unreachable: yield* fail({ url: join(home, "missing") }),
        noRef: yield* fail({ url: repo, ref: "nope" }),
        noFolder: yield* fail({ url: repo, path: "elsewhere" }),
        outside: yield* fail({ url: repo, path: "../x" }),
        option: yield* fail({ url: repo, ref: `--upload-pack=touch ${join(home, "ran")}` }),
        noManifest: yield* fail({ url: repo }),
        takenByUser: yield* fail({ url: repo, path: "sub" }),
      }
    }),
  )

  expect(failures.unreachable.reason).toMatch(/^Could not fetch .*missing/)
  expect(failures.noRef.reason).toMatch(/nope/)
  expect(failures.noFolder.reason).toBe(
    `Could not fetch ${repo}: The repository has no folder elsewhere.`,
  )
  expect(failures.option.reason).toMatch(/is not a branch, tag or commit id/)
  expect(existsSync(join(home, "ran"))).toBe(false)
  expect(failures.outside.reason).toBe("--path ../x leads out of the repository.")
  expect(failures.noManifest.reason).toBe(
    `${repo} has no package.json, so it holds no ivin plugin.`,
  )
  expect(failures.takenByUser.reason).toContain(join(home, "plugins", "mine"))
  expect(Object.values(failures).map(({ problem }) => problem)).toEqual([
    "notFetched",
    "notFetched",
    "noFolder",
    "noFolder",
    "badRef",
    "noPlugin",
    "idOfUserPlugin",
  ])
  expect(failures.noRef.gitOutput).toMatch(/nope/)
  expect(failures.noFolder.gitOutput).toBeUndefined()
  expect(readdirSync(join(home, "external-plugins"))).toEqual([])
})

test("install refuses an id an external plugin already has", async () => {
  const home = tempDir("home")
  const repo = repository(hello("v1"))

  const reason = await withServer(home, (client) =>
    Effect.gen(function* () {
      yield* client["plugin.install"]({ url: repo })
      return yield* client["plugin.install"]({ url: repo }).pipe(
        Effect.flip,
        Effect.map((error) => error.reason),
      )
    }),
  )

  expect(reason).toMatch(/already installed: update it with ivin plugin update hello/)
})

test("a repository that asks for credentials fails at once instead of waiting for a prompt", async () => {
  const home = tempDir("home")
  const server = createServer((_, response) => {
    response.writeHead(401, { "WWW-Authenticate": 'Basic realm="ivin"' }).end()
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo

  try {
    const reason = await withServer(home, (client) =>
      client["plugin.install"]({ url: `http://127.0.0.1:${port}/private.git` }).pipe(
        Effect.flip,
        Effect.map((error) => error.reason),
        Effect.timeout("20 seconds"),
      ),
    )
    expect(reason).toMatch(/^Could not fetch http:\/\/127\.0\.0\.1:\d+\/private\.git: /)
  } finally {
    server.close()
  }
})

test("uninstall removes the plugin from the window, its folder, its source and its trust", async () => {
  const home = tempDir("home")
  const repo = repository(hello("v1"))

  const result = await withServer(home, (client) =>
    Effect.gen(function* () {
      yield* client["plugin.install"]({ url: repo })
      const offered = yield* snapshot(client)
      yield* client["plugin.trustExternal"]({ id: "hello", hash: offered!.hash })
      const window = yield* forkWatch(client["plugin.list"](), (listed) =>
        listed.pipe(Stream.take(2), Stream.runCollect),
      )
      yield* client["plugin.uninstall"]({ id: "hello" })
      const listed = yield* Fiber.join(window)
      const status = yield* client["plugin.status"]()
      // Installed again, the same files are not trusted by the earlier answer.
      yield* client["plugin.install"]({ url: repo })
      return { listed, status, again: yield* snapshot(client) }
    }),
  )

  expect(result.listed).toMatchObject([
    { _tag: "compiled", id: "hello" },
    { _tag: "removed", id: "hello" },
  ])
  expect(result.status).toEqual([])
  expect(result.again?.state).toBe("new")
})

test("uninstall of an id no external plugin has fails", async () => {
  const failure = await withServer(tempDir("home"), (client) =>
    client["plugin.uninstall"]({ id: "nothing" }).pipe(Effect.flip),
  )
  expect(failure).toMatchObject({ _tag: "PluginNotFound", id: "nothing" })
})
