import { expect, test } from "vitest"
import { pastedTexts } from "./pasted-texts.ts"

const block = (text: string) => `<pasted-text chars="${text.length}">\n${text}\n</pasted-text>`

test("the pasted texts of a message come in order, a closing tag inside one included", () => {
  const tricky = "a\n</pasted-text>\nb"
  expect(pastedTexts(`see ${block("first")} and ${block(tricky)} end`)).toEqual(["first", tricky])
})

test("a block whose size does not match is no pasted text", () => {
  expect(pastedTexts('<pasted-text chars="99">\nshort\n</pasted-text>')).toEqual([])
})

test("a block written inside a quote is no pasted text of the message", () => {
  const inner = block("quoted")
  const quote = `<quoted-text chars="${inner.length}" item="m1">\n${inner}\n</quoted-text>`
  expect(pastedTexts(`${quote} ${block("real")}`)).toEqual(["real"])
})
