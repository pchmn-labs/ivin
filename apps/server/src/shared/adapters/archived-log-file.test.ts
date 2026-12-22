import { existsSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { appendToLog, archiveOf, readLog } from "./archived-log-file.ts"

test("a log past its limit becomes one archive, which replaces the older one", () => {
  const path = join(mkdtempSync(join(tmpdir(), "log-")), "logs", "demo.log")
  for (let i = 0; i < 25; i++) appendToLog(path, `${i} ${"x".repeat(98)}`, 1000)

  expect(readFileSync(archiveOf(path), "utf8").split("\n")[0]).toMatch(/^10 /)
  expect(readLog(path).at(-1)).toMatch(/^24 /)
  expect(readLog(path)[0]).toMatch(/^10 /)
  expect(existsSync(path)).toBe(true)
})
