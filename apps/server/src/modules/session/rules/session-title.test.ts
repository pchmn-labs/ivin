import { expect, test } from "vitest"
import { attachedFileBlock } from "@ivin/contracts/attached-file"
import { quotedBlock } from "@ivin/contracts/quoted-text"
import { titleFromMessage } from "./session-title.ts"

test("the title is the first non-empty line of the message, trimmed", () => {
  expect(titleFromMessage("  \n  Fix the login bug  \nand add a test")).toBe("Fix the login bug")
})

test("a long first line is truncated with an ellipsis", () => {
  const title = titleFromMessage("a".repeat(200))

  expect(title).toHaveLength(60)
  expect(title.endsWith("…")).toBe(true)
})

test("a blank message gives an empty title", () => {
  expect(titleFromMessage("  \n ")).toBe("")
})

test("image markers are left out of the title, and a message of images alone gives no title", () => {
  expect(titleFromMessage("[Image #1]\nThe button  [Image #2] overflows")).toBe(
    "The button overflows",
  )
  expect(titleFromMessage("[Image #1] [Image #2]")).toBe("")
})

test("a pasted text never makes the title: the title comes from what the user typed", () => {
  const pasted = 'fix this <pasted-text chars="9">\none\ntwo\nx\n</pasted-text>'
  expect(titleFromMessage(pasted)).toBe("fix this")
  expect(titleFromMessage('<pasted-text chars="3">\nabc\n</pasted-text>\nwhy does it fail?')).toBe(
    "why does it fail?",
  )
})

test("a quote never makes the title", () => {
  const quote = quotedBlock({ text: "We keep SQLite", itemId: "m1", role: "assistant" })
  expect(titleFromMessage(`${quote}\nwhy not a file?`)).toBe("why not a file?")
})

test("an attached file's block is left out of the title", () => {
  const file = attachedFileBlock({ path: "/files/s1/a/report.pdf", bytes: 10 })
  expect(titleFromMessage(`${file} Summarize this`)).toBe("Summarize this")
})
