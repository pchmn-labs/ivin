import { expect, test } from "vitest"
import { isBigPaste, pastedBlock, splitPastes } from "./pasted-text.ts"

test("a paste is big past 20 lines or 3000 characters, whichever comes first", () => {
  expect(isBigPaste(Array(20).fill("a").join("\n"))).toBe(false)
  expect(isBigPaste(Array(21).fill("a").join("\n"))).toBe(true)
  expect(isBigPaste("a".repeat(3000))).toBe(false)
  expect(isBigPaste("a".repeat(3001))).toBe(true)
})

test("a block is found again in the text around it, however many it holds", () => {
  const text = `before ${pastedBlock("one\ntwo")} between ${pastedBlock("three")} after`
  expect(splitPastes(text)).toEqual([
    { type: "text", text: "before " },
    { type: "paste", text: "one\ntwo" },
    { type: "text", text: " between " },
    { type: "paste", text: "three" },
    { type: "text", text: " after" },
  ])
})

test("a pasted text that holds a closing tag does not end its block early", () => {
  const inner = 'x\n</pasted-text>\n<pasted-text chars="9">\ny'
  expect(splitPastes(pastedBlock(inner))).toEqual([{ type: "paste", text: inner }])
})

test("a tag that is no block of ours stays text", () => {
  const text = 'see <pasted-text chars="5">\nabc</pasted-text> here'
  expect(splitPastes(text)).toEqual([{ type: "text", text }])
})
