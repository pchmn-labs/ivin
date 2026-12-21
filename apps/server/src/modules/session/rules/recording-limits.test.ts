import { expect, test } from "vitest"
import { recordingTail, recordingsToDelete } from "./recording-limits.ts"

test("the least recently written recordings are deleted until the rest fits", () => {
  const files = [
    { name: "new", size: 40, modifiedAt: 3 },
    { name: "old", size: 30, modifiedAt: 1 },
    { name: "mid", size: 30, modifiedAt: 2 },
  ]

  expect(recordingsToDelete(files, 100)).toEqual([])
  expect(recordingsToDelete(files, 70)).toEqual(["old"])
  expect(recordingsToDelete(files, 39)).toEqual(["old", "mid", "new"])
})

test("a recording past its limit keeps its last whole lines", () => {
  const text = Buffer.from("first\nsecond\nthird\n")

  expect(recordingTail(text, 100).toString()).toBe("first\nsecond\nthird\n")
  expect(recordingTail(text, 13).toString()).toBe("second\nthird\n")
  expect(recordingTail(text, 12).toString()).toBe("third\n")
  expect(recordingTail(text, 6).toString()).toBe("third\n")
  expect(recordingTail(text, 3).toString()).toBe("")
})

test("a last line longer than the limit is dropped, and the lines before it kept", () => {
  const text = Buffer.from(`first\nsecond\n${"x".repeat(50)}\n`)

  expect(recordingTail(text, 10).toString()).toBe("second\n")
})
