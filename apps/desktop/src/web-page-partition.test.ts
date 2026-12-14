import { expect, test } from "vitest"
import { webPagePartition } from "./web-page-partition.ts"

test("a page with no project takes the shared storage", () => {
  expect(webPagePartition(undefined)).toBe("persist:browser")
  expect(webPagePartition("")).toBe("persist:browser")
  expect(webPagePartition(42)).toBe("persist:browser")
})

test("each project has its own persistent storage, the same at each opening", () => {
  const a = webPagePartition("/Users/me/client-a")
  expect(a).toMatch(/^persist:browser:[0-9a-f]{32}$/)
  expect(webPagePartition("/Users/me/client-a")).toBe(a)
  expect(webPagePartition("/Users/me/client-b")).not.toBe(a)
})
