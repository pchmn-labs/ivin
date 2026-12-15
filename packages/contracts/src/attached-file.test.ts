import { expect, test } from "vitest"
import {
  attachedFileBlock,
  attachedFileName,
  splitAttachedFiles,
  withAttachedFileLabels,
} from "./attached-file.ts"

const report = { path: "/data/files/s1/a1/report 1.pdf", bytes: 2048 }

test("a block is found again in the text around it", () => {
  const text = `read ${attachedFileBlock(report)} and ${attachedFileBlock({ ...report, bytes: 1 })}.`
  expect(splitAttachedFiles(text)).toEqual([
    { type: "text", text: "read " },
    { type: "file", file: report },
    { type: "text", text: " and " },
    { type: "file", file: { ...report, bytes: 1 } },
    { type: "text", text: "." },
  ])
})

test("a tag that is no block of ours stays text", () => {
  const text =
    '<attached-file bytes="x">/a</attached-file> <attached-file bytes="1">/a\nb</attached-file>'
  expect(splitAttachedFiles(text)).toEqual([{ type: "text", text }])
})

test("a block reads as its file's name in a label", () => {
  expect(withAttachedFileLabels(`see ${attachedFileBlock(report)}`)).toBe("see [report 1.pdf]")
  expect(attachedFileName("C:\\files\\a.txt")).toBe("a.txt")
})

test("a block whose folders hold a `<` is still found, with its whole path", () => {
  const custom = { path: "/tmp/ivin<test/files/s1/a1/report.pdf", bytes: 3 }
  expect(splitAttachedFiles(`see ${attachedFileBlock(custom)} now`)).toEqual([
    { type: "text", text: "see " },
    { type: "file", file: custom },
    { type: "text", text: " now" },
  ])
})
