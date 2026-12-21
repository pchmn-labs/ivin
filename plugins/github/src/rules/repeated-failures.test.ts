import { expect, test } from "vitest"
import { onceADay } from "./repeated-failures.ts"

test("a failure is logged when it first happens, and again only a day later", () => {
  const lines: string[] = []
  let now = 0
  const log = onceADay(
    (line) => lines.push(line),
    () => now,
  )
  log("no folder")
  now += 60_000
  log("no folder")
  log("gh missing")
  now += 24 * 60 * 60 * 1000
  log("no folder")
  expect(lines).toEqual(["no folder", "gh missing", "no folder"])
})
