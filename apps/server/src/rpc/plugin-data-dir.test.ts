import { Effect } from "effect"
import { existsSync, rmSync, statSync } from "node:fs"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { type PluginCtxClient as Client, withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { until } from "./test-waits.ts"

vi.setConfig({ testTimeout: 60_000 })

const keeper = `import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
export const activate = (ctx) => {
  const file = join(ctx.dataDir, "launches.txt")
  const launches = (existsSync(file) ? Number(readFileSync(file, "utf8")) : 0) + 1
  writeFileSync(file, String(launches))
  ctx.methods.register("launches", {}, () => launches)
  ctx.methods.register("sql", {}, () => {
    const db = new DatabaseSync(join(ctx.dataDir, "notes.db"))
    db.exec("CREATE TABLE IF NOT EXISTS notes (text TEXT)")
    db.prepare("INSERT INTO notes (text) VALUES (?)").run("hi")
    return db.prepare("SELECT count(*) AS n FROM notes").get().n
  })
}`

const makeKeeper = (home: string) =>
  writePlugin(home, "keeper", {
    "package.json": packageJson({ id: "keeper", server: "src/server.ts" }),
    "src/server.ts": keeper,
  })

const run = (client: Client, method: string) =>
  until(
    client["plugin.run"]({ method, args: null }).pipe(
      Effect.map((value) => ({ value })),
      Effect.catchIf(
        (error) => error.code === "not_found",
        () => Effect.succeed(null),
      ),
    ),
    (result) => result !== null,
  ).pipe(Effect.map((result) => result!.value))

test("a plugin's data folder is private, survives a relaunch and holds a sqlite database", async () => {
  const home = tempDir("home")
  makeKeeper(home)
  const launch = () =>
    withPluginServer(home, (client) =>
      Effect.gen(function* () {
        return {
          launches: yield* run(client, "keeper.launches"),
          rows: yield* run(client, "keeper.sql"),
        }
      }),
    )
  const reloaded = await withPluginServer(home, (client) =>
    Effect.gen(function* () {
      yield* run(client, "keeper.launches")
      yield* client["plugin.reload"]({ id: "keeper" })
      return yield* run(client, "keeper.launches")
    }),
  )
  expect(reloaded).toBe(2)
  rmSync(join(home, "data"), { recursive: true })
  expect(await launch()).toEqual({ launches: 1, rows: 1 })
  expect(await launch()).toEqual({ launches: 2, rows: 2 })
  expect(statSync(join(home, "data", "keeper")).mode & 0o777).toBe(0o700)
})

test("removing a plugin deletes its data folder", async () => {
  const home = tempDir("home")
  makeKeeper(home)
  await withPluginServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* run(client, "keeper.launches")
        expect(existsSync(join(home, "data", "keeper"))).toBe(true)
        rmSync(join(home, "plugins", "keeper"), { recursive: true })
        yield* until(
          Effect.sync(() => existsSync(join(home, "data", "keeper"))),
          (there) => !there,
        )
      }),
    { watchFolders: true },
  )
})
