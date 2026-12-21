import { expect, test } from "vitest"
import { compareVersions } from "./version.ts"

test("versions compare number by number, not as text", () => {
  expect(compareVersions("0.10.0", "0.9.0")).toBe(1)
  expect(compareVersions("1.0.0", "1.0.0")).toBe(0)
  expect(compareVersions("0.3.2", "0.4.0")).toBe(-1)
  expect(compareVersions("v0.4.0", "0.4.0")).toBe(0)
})

test("a beta comes before its version and after the betas numbered below it", () => {
  expect(compareVersions("0.1.0-beta.1", "0.1.0-beta.2")).toBe(-1)
  expect(compareVersions("0.1.0-beta.10", "0.1.0-beta.9")).toBe(1)
  expect(compareVersions("0.1.0-beta.2", "0.1.0")).toBe(-1)
  expect(compareVersions("0.1.0", "0.1.0-beta.2")).toBe(1)
  expect(compareVersions("0.2.0-beta.0", "0.1.0")).toBe(1)
  expect(compareVersions("v0.1.0-beta.0", "0.1.0-beta.0")).toBe(0)
})

test("a version that is not three numbers, with or without a beta suffix, compares as unknown", () => {
  expect(compareVersions("0.4", "0.4.0")).toBeNull()
  expect(compareVersions("0.4.0-", "0.3.0")).toBeNull()
  expect(compareVersions("latest", "0.3.0")).toBeNull()
})
