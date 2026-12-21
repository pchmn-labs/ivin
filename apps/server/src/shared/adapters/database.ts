import { Context, Effect, Layer } from "effect"
import { DatabaseSync, type StatementSync } from "node:sqlite"
import { readdirSync, renameSync, rmSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import {
  DatabaseMigrationFailed,
  DatabaseUnreadable,
  migrations,
  runMigrations,
  schemaVersion,
  type Migration,
} from "./migrations.ts"

export class Database extends Context.Service<Database, DatabaseSync>()("ivin/server/Database") {}

// Some SQL is built per call (variable lists), so the cache must not grow without bound.
const STATEMENT_CACHE_SIZE = 256

export const cachePreparedStatements = (db: DatabaseSync, size = STATEMENT_CACHE_SIZE) => {
  const prepare = db.prepare.bind(db)
  const cache = new Map<string, StatementSync>()
  db.prepare = (sql: string) => {
    const cached = cache.get(sql)
    if (cached) {
      cache.delete(sql)
      cache.set(sql, cached)
      return cached
    }
    const statement = prepare(sql)
    if (cache.size >= size) cache.delete(cache.keys().next().value as string)
    cache.set(sql, statement)
    return statement
  }
}

const backUpBeforeMigrating = (db: DatabaseSync, path: string, known: readonly Migration[]) => {
  if (path === ":memory:" || path === "") return
  const from = schemaVersion(db)
  if (from === 0 || !known.some((migration) => migration.version > from)) return
  const prefix = `${basename(path)}.before-v`
  const copy = join(dirname(path), `${prefix}${from}`)
  const partial = `${copy}.partial`
  rmSync(partial, { force: true })
  // The database is in WAL mode, so a file copy would be stale.
  db.prepare("VACUUM INTO ?").run(partial)
  for (const name of readdirSync(dirname(path)))
    if (name.startsWith(prefix) && join(dirname(path), name) !== partial)
      rmSync(join(dirname(path), name), { force: true })
  renameSync(partial, copy)
}

export const layerDatabase = (path: string, known: readonly Migration[] = migrations) =>
  Layer.effect(Database)(
    Effect.acquireRelease(
      Effect.try({
        try: () => {
          const db = new DatabaseSync(path)
          try {
            db.exec("PRAGMA busy_timeout = 5000")
            db.exec("PRAGMA journal_mode = WAL")
            // NORMAL under WAL can lose the last commits on power loss, never corrupt the file.
            db.exec("PRAGMA synchronous = NORMAL")
            db.exec("PRAGMA temp_store = MEMORY")
            // Reads the file, so a file that is not a database fails here.
            schemaVersion(db)
          } catch (error) {
            db.close()
            throw error
          }
          cachePreparedStatements(db)
          return db
        },
        catch: (error) =>
          new DatabaseUnreadable({
            detail: String(error),
            // SQLITE_NOTADB (26) and SQLITE_CORRUPT (11): a locked or unreadable file is intact.
            damaged: [11, 26].includes((error as { errcode?: number }).errcode ?? 0),
          }),
      }),
      (db) =>
        Effect.sync(() => {
          try {
            db.exec("PRAGMA optimize")
          } finally {
            db.close()
          }
        }),
    ).pipe(
      Effect.tap((db) =>
        Effect.try({
          try: () => backUpBeforeMigrating(db, path, known),
          catch: (error) =>
            new DatabaseMigrationFailed({
              version: schemaVersion(db) + 1,
              detail: `the copy before it failed: ${String(error)}`,
            }),
        }),
      ),
      Effect.tap((db) => runMigrations(db, known)),
    ),
  )
