import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { moveDatabaseAside } from "./move-database-aside.ts"

test("the database and its WAL files are renamed beside it, and an earlier set stays", () => {
  const folder = mkdtempSync(join(tmpdir(), "move-aside-"))
  const database = join(folder, "ivin.db")
  writeFileSync(database, "first")
  writeFileSync(`${database}-wal`, "wal")
  const now = new Date("2026-12-04T10:00:00Z")
  expect(moveDatabaseAside(database, now)).toBe(`${database}.corrupt-2026-12-04`)
  expect(existsSync(database)).toBe(false)
  expect(existsSync(`${database}-wal`)).toBe(false)
  expect(readFileSync(`${database}.corrupt-2026-12-04-wal`, "utf8")).toBe("wal")

  writeFileSync(database, "second")
  moveDatabaseAside(database, now)
  expect(readFileSync(`${database}.corrupt-2026-12-04`, "utf8")).toBe("first")
  expect(readFileSync(`${database}.corrupt-2026-12-04-2`, "utf8")).toBe("second")
})
