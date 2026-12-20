import { Effect } from "effect"
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test } from "vitest"
import { DatabaseSync } from "node:sqlite"
import { cachePreparedStatements, Database, layerDatabase } from "./database.ts"
import type { Migration } from "./migrations.ts"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const withFileDatabase = <A>(use: (db: typeof Database.Service) => A) => {
  const dir = mkdtempSync(join(tmpdir(), "ivin-db-"))
  dirs.push(dir)
  return Effect.runPromise(
    Effect.gen(function* () {
      return use(yield* Database)
    }).pipe(Effect.provide(layerDatabase(join(dir, "ivin.db"))), Effect.scoped),
  )
}

test("a file database syncs with NORMAL under WAL", async () => {
  const { synchronous, journalMode } = await withFileDatabase((db) => ({
    synchronous: (db.prepare("PRAGMA synchronous").get() as { synchronous: number }).synchronous,
    journalMode: (db.prepare("PRAGMA journal_mode").get() as { journal_mode: string }).journal_mode,
  }))

  expect(synchronous).toBe(1)
  expect(journalMode).toBe("wal")
})

test("the same SQL text gives the same prepared statement", async () => {
  const same = await withFileDatabase(
    (db) => db.prepare("SELECT 1 AS one") === db.prepare("SELECT 1 AS one"),
  )

  expect(same).toBe(true)
})

test("the statement cache stays bounded and still answers after eviction", async () => {
  const answers = await withFileDatabase((db) =>
    Array.from(
      { length: 1000 },
      (_, i) => (db.prepare(`SELECT ${i} AS n`).get() as { n: number }).n,
    ),
  )

  expect(answers[0]).toBe(0)
  expect(answers[999]).toBe(999)
})

const folderOfTest = () => {
  const dir = mkdtempSync(join(tmpdir(), "ivin-db-"))
  dirs.push(dir)
  return dir
}
const open = (path: string, known: readonly Migration[]) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* Database
    }).pipe(Effect.provide(layerDatabase(path, known)), Effect.scoped),
  )
const table = (version: number): Migration => ({
  version,
  sql: `CREATE TABLE t${version} (id INTEGER)`,
})

test("a migration leaves a copy named for the version it started from, and drops the older one", async () => {
  const dir = folderOfTest()
  const path = join(dir, "ivin.db")
  await open(path, [table(1)])
  expect(readdirSync(dir).some((name) => name.includes(".before-v"))).toBe(false)

  await open(path, [table(1), table(2)])
  expect(readdirSync(dir).filter((name) => name.includes(".before-v"))).toEqual([
    "ivin.db.before-v1",
  ])

  await open(path, [table(1), table(2), table(3)])
  expect(readdirSync(dir).filter((name) => name.includes(".before-v"))).toEqual([
    "ivin.db.before-v2",
  ])

  await open(path, [table(1), table(2), table(3)])
  expect(existsSync(join(dir, "ivin.db.before-v2"))).toBe(true)
})

test("a file that is not a database fails as unreadable, and a failed migration as such", async () => {
  const dir = folderOfTest()
  const garbage = join(dir, "garbage.db")
  writeFileSync(garbage, "this is not a database\n".repeat(400))
  await expect(open(garbage, [table(1)])).rejects.toMatchObject({
    message: expect.stringContaining("cannot be opened"),
    damaged: true,
  })

  const path = join(dir, "ivin.db")
  await open(path, [table(1)])
  await expect(
    open(path, [table(1), { version: 2, sql: "THIS IS NOT SQL" }]),
  ).rejects.toMatchObject({ message: expect.stringContaining("Migration 2") })
})

test("the statement cache evicts the statement used least recently", () => {
  const db = new DatabaseSync(":memory:")
  cachePreparedStatements(db, 2)
  const first = db.prepare("SELECT 1")
  db.prepare("SELECT 2")
  db.prepare("SELECT 1")

  db.prepare("SELECT 3")

  expect(db.prepare("SELECT 1")).toBe(first)
})
