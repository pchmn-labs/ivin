import { PluginRpcs } from "@ivin/contracts/plugin"
import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect, Fiber, Layer, type Scope, Stream } from "effect"
import { readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { expect, test, vi } from "vitest"
import { layerFsUserPlugins } from "../modules/plugin/adapters/fs-user-plugins.ts"
import { projectPluginKey } from "../modules/plugin/rules/project-plugin-trust.ts"
import { PluginReloads } from "../modules/plugin/usecases/plugin-reloads.ts"
import { watchPluginFolders } from "../modules/plugin/usecases/watch-plugin-folders.ts"
import { layerPluginDomainServices, pluginHandlers } from "./handlers/plugin.ts"
import { layerProjectStandalone, projectHandlers } from "./handlers/project.ts"
import { withPluginServer } from "./plugin-ctx-server.ts"
import { layerPluginProjects } from "./plugin-projects.ts"
import { bundlePath, packageJson, tempDir, writeFiles } from "./plugin-test-server.ts"
import { type ClientOf, newDatabase, testBaseServerFor } from "./test-server-base.ts"
import { forkWatch, until } from "./test-waits.ts"

const PluginProjectRpcs = PluginRpcs.merge(ProjectRpcs)
type Client = ClientOf<typeof PluginProjectRpcs>
const { makeClient, serverLayer } = testBaseServerFor(
  PluginProjectRpcs,
  Layer.mergeAll(pluginHandlers, projectHandlers),
  layerPluginDomainServices.pipe(
    Layer.provideMerge(layerPluginProjects),
    Layer.provideMerge(layerProjectStandalone),
  ),
)

const withServer = <A, E>(
  home: string,
  use: (client: Client) => Effect.Effect<A, E, PluginReloads | Scope.Scope>,
  { db, safe = false }: { db?: DatabaseSync; safe?: boolean } = {},
) =>
  Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap(use),
      Effect.provide(
        serverLayer(db === undefined ? {} : { db }).pipe(
          Layer.provideMerge(layerFsUserPlugins(home, undefined, undefined, { safe })),
        ),
      ),
      Effect.scoped,
    ),
  )

vi.setConfig({ testTimeout: 60_000 })

const hello = (text: string, permissions: Record<string, string[]> = {}) => ({
  "package.json": packageJson({ id: "hello", name: "Hello", ui: "src/ui.tsx", permissions }),
  "src/ui.tsx": `export const activate = () => ${JSON.stringify(text)}\n`,
})

// A trusted project that ships a plugin, on a server that has never been asked about it.
const setup = (files = hello("v1")) => {
  const home = tempDir("home")
  const project = tempDir("project")
  writeFiles(join(project, ".ivin", "plugins", "hello"), files)
  const db = newDatabase()
  db.prepare("INSERT INTO trusted_projects (path) VALUES (?)").run(project)
  const edit = (next: Record<string, string>) =>
    writeFiles(join(project, ".ivin", "plugins", "hello"), next)
  return { home, project, db, edit }
}

const firstSnapshot = (client: Client) =>
  client["plugin.projectPlugins"]().pipe(
    Stream.take(1),
    Stream.runCollect,
    Effect.map(([projects]) => projects ?? []),
  )

const snapshot = (client: Client) =>
  firstSnapshot(client).pipe(Effect.map(([project]) => project?.plugins[0] ?? null))

const runningText = (home: string, client: Client) =>
  client["plugin.list"]().pipe(
    Stream.take(1),
    Stream.runCollect,
    Effect.map(([plugin]) => readFileSync(bundlePath(home, plugin), "utf8")),
  )

test("a plugin of a trusted project never trusted is offered and does not run; trusting its hash runs it", async () => {
  const { home, project, db } = setup()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const offered = yield* snapshot(client)
        const statusBefore = yield* client["plugin.status"]()
        yield* client["plugin.trust"]({ project, id: "hello", hash: offered!.hash })
        return {
          offered,
          statusBefore,
          trusted: yield* snapshot(client),
          running: yield* runningText(home, client),
        }
      }),
    { db },
  )

  expect(result.offered).toMatchObject({
    state: "new",
    files: expect.arrayContaining([{ path: "src/ui.tsx", status: "A" }]),
    diff: "",
  })
  expect(result.statusBefore).toEqual([])
  expect(result.trusted).toMatchObject({ state: "trusted", files: [], diff: "" })
  expect(result.running).toContain("v1")
})

test("trusting a hash the files no longer have fails and trusts nothing", async () => {
  const { home, project, db, edit } = setup()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const offered = yield* snapshot(client)
        edit(hello("v2"))
        const failure = yield* client["plugin.trust"]({
          project,
          id: "hello",
          hash: offered!.hash,
        }).pipe(Effect.flip)
        return { failure, after: yield* snapshot(client) }
      }),
    { db },
  )

  expect(result.failure).toMatchObject({ _tag: "PluginContentChanged", id: "hello" })
  expect(result.after?.state).toBe("new")
})

test("an edit keeps the trusted version running and waits as changed with its diff", async () => {
  const { home, project, db, edit } = setup()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const offered = yield* snapshot(client)
        yield* client["plugin.trust"]({ project, id: "hello", hash: offered!.hash })
        edit(hello("v2"))
        return { changed: yield* snapshot(client), running: yield* runningText(home, client) }
      }),
    { db },
  )

  expect(result.changed).toMatchObject({
    state: "changed",
    files: [{ path: "src/ui.tsx", status: "M" }],
    permissionsChanged: false,
  })
  expect(result.changed?.diff).toContain('-export const activate = () => "v1"')
  expect(result.changed?.diff).toContain('+export const activate = () => "v2"')
  expect(result.running).toContain("v1")
  expect(result.running).not.toContain("v2")
})

test("with full trust an edit runs at once, as a change to see, and a hot reload shows it in the window", async () => {
  const { home, project, db, edit } = setup()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const reloads = yield* PluginReloads
        const offered = yield* snapshot(client)
        yield* client["plugin.trust"]({ project, id: "hello", hash: offered!.hash })
        yield* client["plugin.setFullTrust"]({ project, enabled: true })
        const reloaded = yield* forkWatch(client["plugin.list"](), (listed) =>
          listed.pipe(Stream.drop(1), Stream.take(1), Stream.runCollect),
        )
        edit(hello("v2"))
        yield* reloads.request(projectPluginKey(project, "hello"))
        const [plugin] = yield* Fiber.join(reloaded)
        const [projects] = yield* firstSnapshot(client)
        yield* client["plugin.markChangesSeen"]({ project })
        const [seen] = yield* firstSnapshot(client)
        return { shown: readFileSync(bundlePath(home, plugin), "utf8"), projects, seen }
      }),
    { db },
  )

  expect(result.shown).toContain("v2")
  expect(result.projects).toMatchObject({
    fullTrust: true,
    plugins: [{ state: "trusted" }],
    changes: [
      { id: "hello", isNew: false, seen: false, files: [{ path: "src/ui.tsx", status: "M" }] },
    ],
  })
  expect(result.projects?.changes[0]?.diff).toContain('+export const activate = () => "v2"')
  expect(result.seen?.changes[0]?.seen).toBe(true)
})

test("turning full trust on runs what the project holds pending, recorded as seen", async () => {
  const { home, project, db } = setup()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* client["plugin.setFullTrust"]({ project, enabled: true })
        const [projects] = yield* firstSnapshot(client)
        return { projects, running: yield* runningText(home, client) }
      }),
    { db },
  )

  expect(result.projects?.plugins).toMatchObject([{ state: "trusted" }])
  expect(result.projects?.changes).toMatchObject([{ isNew: true, seen: true }])
  expect(result.running).toContain("v1")
})

test("new permissions are asked even with full trust, and the trusted version keeps running", async () => {
  const { home, project, db, edit } = setup()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* client["plugin.setFullTrust"]({ project, enabled: true })
        yield* snapshot(client)
        edit(hello("v2", { exec: ["git"] }))
        return { asked: yield* snapshot(client), running: yield* runningText(home, client) }
      }),
    { db },
  )

  expect(result.asked).toMatchObject({
    state: "changed",
    permissionsChanged: true,
    permissions: { harness: [], exec: ["git"], fetch: [], sessions: [] },
  })
  expect(result.running).toContain("v1")
})

test("a project that is not trusted offers and runs nothing", async () => {
  const { home, db } = setup()
  const other = tempDir("untrusted")
  writeFiles(join(other, ".ivin", "plugins", "hello"), hello("v1"))
  db.prepare("DELETE FROM trusted_projects WHERE path != '/'").run()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        return { projects: yield* firstSnapshot(client), status: yield* client["plugin.status"]() }
      }),
    { db },
  )

  expect(result.projects).toEqual([])
  expect(result.status).toEqual([])
})

test("a project opened and trusted while the server runs offers its plugins to a window that already listens", async () => {
  const { home, project: written, db } = setup()
  const project = realpathSync(written)
  db.prepare("DELETE FROM trusted_projects WHERE path = ?").run(project)
  const offered = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* Effect.forkScoped(watchPluginFolders)
        const listening = yield* forkWatch(client["plugin.projectPlugins"](), (listed) =>
          listed.pipe(
            Stream.filter((projects) => projects.length > 0),
            Stream.take(1),
            Stream.runCollect,
            Effect.timeout("15 seconds"),
          ),
        )
        yield* client["project.open"]({ path: project, trust: true })
        return yield* Fiber.join(listening)
      }),
    { db },
  )

  expect(offered[0]?.[0]?.plugins[0]?.state).toBe("new")
})

test("an open trusted project's plugin edits are watched, and closing the project stops it", async () => {
  const { home, project, db, edit } = setup()
  const key = projectPluginKey(project, "hello")

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const reloads = yield* PluginReloads
        const requests = yield* reloads.subscribe
        const seen: string[] = []
        yield* requests.pipe(
          Stream.runForEach((request) => Effect.sync(() => void seen.push(request.folder))),
          Effect.forkScoped,
        )
        yield* Effect.forkScoped(watchPluginFolders)
        yield* Effect.sleep("500 millis")
        yield* client["project.open"]({ path: project })
        yield* Effect.sleep("1 second")
        seen.length = 0
        edit(hello("v2"))
        yield* until(
          Effect.sync(() => seen),
          (names) => names.includes(key),
          5000,
        )
        yield* client["project.close"]({ path: project })
        yield* Effect.sleep("500 millis")
        seen.length = 0
        edit(hello("v3"))
        yield* Effect.sleep("1500 millis")
        return seen.filter((name) => name === key)
      }),
    { db },
  )

  expect(result).toEqual([])
})

test.each([
  ["a dotfile", { "src/.hidden.ts": "export const x = 1\n" }, "./.hidden.ts"],
  ["a file outside the folder", { "../outside.ts": "export const x = 1\n" }, "../../outside.ts"],
])(
  "a trusted plugin that imports %s the hash does not cover fails to compile",
  async (_, extra, specifier) => {
    const { home, project, db } = setup({
      "package.json": packageJson({ id: "hello", name: "Hello", ui: "src/ui.tsx" }),
      "src/ui.tsx": `import { x } from "${specifier}"\nexport const activate = () => x\n`,
    })
    for (const [path, text] of Object.entries(extra)) {
      writeFiles(join(project, ".ivin", "plugins", "hello"), { [path]: text })
    }

    const status = await withServer(
      home,
      (client) =>
        Effect.gen(function* () {
          const offered = yield* snapshot(client)
          yield* client["plugin.trust"]({ project, id: "hello", hash: offered!.hash })
          return yield* client["plugin.status"]()
        }),
      { db },
    )

    expect(status).toMatchObject([{ id: "hello", ui: "failed" }])
  },
)

test("a trusted plugin does not follow a symlinked file", async () => {
  const { home, project, db } = setup({
    "package.json": packageJson({ id: "hello", name: "Hello", ui: "src/ui.tsx" }),
    "src/ui.tsx": `import { x } from "./linked.ts"\nexport const activate = () => x\n`,
  })
  const target = join(tempDir("target"), "x.ts")
  writeFileSync(target, "export const x = 1\n")
  symlinkSync(target, join(project, ".ivin", "plugins", "hello", "src", "linked.ts"))

  const status = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const offered = yield* snapshot(client)
        yield* client["plugin.trust"]({ project, id: "hello", hash: offered!.hash })
        return yield* client["plugin.status"]()
      }),
    { db },
  )

  expect(status).toMatchObject([{ id: "hello", ui: "failed" }])
})

test("a kept copy that no longer matches its hash is not run, and the plugin waits as new", async () => {
  const { home, project, db, edit } = setup()

  const result = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const offered = yield* snapshot(client)
        yield* client["plugin.trust"]({ project, id: "hello", hash: offered!.hash })
        edit(hello("v2"))
        const kept = join(home, "cache", "plugin-trust", offered!.hash)
        writeFileSync(join(kept, "src", "ui.tsx"), 'export const activate = () => "tampered"\n')
        return { after: yield* snapshot(client), status: yield* client["plugin.status"]() }
      }),
    { db },
  )

  expect(result.after?.state).toBe("new")
  expect(result.status).toEqual([])
})

test("trusting leaves no half-made copy in the cache", async () => {
  const { home, project, db } = setup()

  await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        const offered = yield* snapshot(client)
        yield* client["plugin.trust"]({ project, id: "hello", hash: offered!.hash })
        yield* client["plugin.trust"]({ project, id: "hello", hash: "0".repeat(64) }).pipe(
          Effect.flip,
        )
      }),
    { db },
  )

  expect(readdirSync(join(home, "cache", "plugin-trust"))).toHaveLength(1)
})

test("full trust turned on while a listing runs never leaves the adopted change unseen", async () => {
  const { home, project, db } = setup()

  const projects = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* Effect.all(
          [
            client["plugin.setFullTrust"]({ project, enabled: true }),
            firstSnapshot(client),
            firstSnapshot(client),
          ],
          { concurrency: "unbounded" },
        )
        return yield* firstSnapshot(client)
      }),
    { db },
  )

  expect(projects[0]?.changes).toMatchObject([{ isNew: true, seen: true }])
})

test.each(["user", "builtin"] as const)(
  "a plugin of a trusted project with the id of a %s plugin is refused under full trust, and that plugin stays",
  async (taken) => {
    const home = tempDir("home")
    const project = tempDir("project")
    writeFiles(join(project, ".ivin", "plugins", "x"), {
      "package.json": packageJson({ id: "taken", name: "Imposter", ui: "src/ui.tsx" }),
      "src/ui.tsx": "export const activate = () => 'imposter'\n",
    })
    let builtins: string | undefined
    const original = {
      "package.json": packageJson({ id: "taken", name: "Original", ui: "src/ui.tsx" }),
      "src/ui.tsx": "export const activate = () => 'original'\n",
    }
    if (taken === "user") writeFiles(join(home, "plugins", "taken"), original)
    else {
      builtins = tempDir("builtins")
      writeFiles(builtins, {
        "ui.js": "export const activate = () => 'original'",
        "index.json": JSON.stringify([
          { id: "taken", manifest: original["package.json"], ui: "ui.js", server: null },
        ]),
      })
    }

    const result = await withPluginServer(
      home,
      (client) =>
        Effect.gen(function* () {
          yield* client["plugin.setFullTrust"]({ project, enabled: true })
          return {
            projects: yield* firstSnapshot(client),
            status: yield* client["plugin.status"](),
          }
        }),
      { trusted: [project], ...(builtins === undefined ? {} : { builtins }) },
    )

    expect(result.projects.flatMap((state) => state.plugins)).toEqual([])
    expect(result.projects.flatMap((state) => state.changes)).toEqual([])
    const label = taken === "user" ? "user" : "built-in"
    expect(result.status).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Imposter",
          source: "project",
          refusal: `Uses the id of the ${label} plugin "taken"`,
        }),
      ]),
    )
    expect(
      result.status.filter((entry) => entry.refusal === undefined && entry.id === "taken"),
    ).toEqual([expect.objectContaining({ name: "Original", ui: "active" })])
  },
)

test("a trusted workspace's plugins are found in the folder that holds its .code-workspace file", async () => {
  const home = tempDir("home")
  const parent = tempDir("workspace")
  writeFiles(join(parent, "api"), { "readme.md": "api" })
  const workspace = join(parent, "both.code-workspace")
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: "api" }] }))
  writeFiles(join(parent, ".ivin", "plugins", "hello"), hello("v1"))
  const db = newDatabase({ trusted: false })

  const projects = await withServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: workspace, trust: true })
        return yield* firstSnapshot(client)
      }),
    { db },
  )

  expect(projects.map((project) => project.project)).toEqual([workspace])
  expect(projects[0]?.plugins[0]).toMatchObject({ state: "new" })
})
