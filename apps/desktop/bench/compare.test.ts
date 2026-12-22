import { expect, test } from "vitest"
import { compare, parseOptions, Results, table, type Measure } from "./compare.ts"

const measure = (before: number[], after: number[], exact = false): Measure => {
  return { name: "Server CPU", unit: "ms per minute", exact, before, after }
}

test("a difference larger than the spread between runs is real", () => {
  expect(compare(measure([310, 325, 340, 330], [170, 175, 180, 190]))).toMatchObject({
    difference: -150,
    spread: 30,
    verdict: "real",
  })
})

test("a difference within the wider spread of the two versions is noise", () => {
  expect(compare(measure([300, 301, 302, 303], [320, 250, 390, 340])).verdict).toBe("noise")
})

test("runs that agree exactly still leave the resolution of the unit as spread", () => {
  expect(compare(measure([10, 10, 10, 10], [20, 20, 20, 20])).verdict).toBe("noise")
})

test("a group that stopped after a run or two gives no verdict", () => {
  expect(compare(measure([300], [100])).verdict).toBe("too few runs")
})

test("an exact measure needs one reading, and any difference is real", () => {
  expect(compare(measure([888], [889], true)).verdict).toBe("real")
})

test("a measure that failed on one version keeps the other's value in the table", () => {
  const results = new Results()
  for (const value of [1, 2, 3, 4]) results.add("before", "Switch tabs", "ms", value)

  expect(table(results.measures.values())).toContain("| Switch tabs (ms) |    2.5 |     - |")
})

test("the options take two refs, and refuse a missing ref, an unknown option or an unknown measure", () => {
  expect(parseOptions(["main", "HEAD", "--profile", "--only", "sessions,idle"])).toEqual({
    before: "main",
    after: "HEAD",
    profile: true,
    only: ["idle", "sessions"],
  })
  expect(parseOptions(["main"])).toMatch(/^Usage/)
  expect(parseOptions(["main", "HEAD", "--fast"])).toMatch(/^Unknown option: --fast/)
  expect(parseOptions(["main", "HEAD", "--only", "sped"])).toMatch(/^Unknown measures: sped/)
  expect(parseOptions(["main", "HEAD", "--only", "idle", "--profile"])).toMatch(/needs/)
})
