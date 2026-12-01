import { expect, test } from "vitest"
import { homeRelative } from "./home-relative.ts"

test("a path under a macOS or Linux home starts with ~", () => {
  expect(homeRelative("/Users/paul/Dev/ivin")).toBe("~/Dev/ivin")
  expect(homeRelative("/home/paul/ivin")).toBe("~/ivin")
  expect(homeRelative("/Users/paul")).toBe("~")
})

test("any other path stays as it is", () => {
  expect(homeRelative("/opt/work/ivin")).toBe("/opt/work/ivin")
  expect(homeRelative("/Users")).toBe("/Users")
  expect(homeRelative("/Users/Shared/ivin")).toBe("/Users/Shared/ivin")
})
