import { expect, test } from "vitest"
import { fileUri, sameUri } from "./file-uri.ts"

test("a path in the working folder and an absolute path give a URI with each segment escaped", () => {
  expect(fileUri("/p/my app/", "src/a b#.ts")).toBe("file:///p/my%20app/src/a%20b%23.ts")
  expect(fileUri("/p", "/other/@scope/x.ts")).toBe("file:///other/%40scope/x.ts")
})

test("URIs that escape a character differently still name one file", () => {
  expect(sameUri("file:///p/%40a/x.ts", "file:///p/@a/x.ts")).toBe(true)
  expect(sameUri("file:///p/a.ts", "file:///p/b.ts")).toBe(false)
  expect(sameUri("file:///p/%E0%A4%A", "file:///p/x")).toBe(false)
})
