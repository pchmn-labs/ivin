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
