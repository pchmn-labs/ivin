import { expect, test } from "vitest"
import { splitBlocks } from "./message-block.ts"
import { pastedBlock } from "./pasted-text.ts"
import { quotedBlock, type QuotedText } from "./quoted-text.ts"

test("a block is found again in the text around it, however many it holds", () => {
  const text = `before ${pastedBlock("one\ntwo")} between ${pastedBlock("three")} after`
  expect(splitBlocks(text)).toEqual([
    { type: "text", text: "before " },
    { type: "paste", text: "one\ntwo" },
    { type: "text", text: " between " },
    { type: "paste", text: "three" },
    { type: "text", text: " after" },
  ])
})

test("a pasted text that holds a closing tag does not end its block early", () => {
  const inner = 'x\n</pasted-text>\n<pasted-text chars="9">\ny'
  expect(splitBlocks(pastedBlock(inner))).toEqual([{ type: "paste", text: inner }])
})

test("a tag that is no block of ours stays text", () => {
  const text = 'see <pasted-text chars="5">\nabc</pasted-text> here'
  expect(splitBlocks(text)).toEqual([{ type: "text", text }])
})

test("a quote is read back with its item, who wrote it and where it stands", () => {
  const part: QuotedText = {
    text: "one\ntwo",
    itemId: "m1",
    role: "assistant",
    range: { start: 4, end: 11 },
  }
  const output: QuotedText = { text: "exit 1", itemId: "t2" }
  expect(splitBlocks(`${quotedBlock(part)}\nwhy?\n${quotedBlock(output)}`)).toEqual([
    { type: "quote", quote: part },
    { type: "text", text: "\nwhy?\n" },
    { type: "quote", quote: output },
  ])
})

test("a block written inside another one stays its text", () => {
  const quote: QuotedText = { text: pastedBlock("a"), itemId: "m1", role: "user" }
  expect(splitBlocks(quotedBlock(quote))).toEqual([{ type: "quote", quote }])
  const paste = quotedBlock(quote)
  expect(splitBlocks(pastedBlock(paste))).toEqual([{ type: "paste", text: paste }])
})

test("a quote keeps an item id that holds markup", () => {
  const quote: QuotedText = { text: "a", itemId: 'x"y>\n<z%', role: "user" }
  expect(splitBlocks(quotedBlock(quote))).toEqual([{ type: "quote", quote }])
})

test("a block with attributes that are not its own stays text", () => {
  for (const text of [
    '<pasted-text chars="1" extra="x">\na\n</pasted-text>',
    '<quoted-text chars="1">\na\n</quoted-text>',
    '<quoted-text chars="1" item="%E0%A4%A">\na\n</quoted-text>',
  ])
    expect(splitBlocks(text)).toEqual([{ type: "text", text }])
})
