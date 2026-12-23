import { expect, test } from "vitest"
import { plainText } from "./pin-text.ts"

test("an attached file reads as its name in a pin's text", () => {
  expect(
    plainText('read <attached-file bytes="9">/data/files/s1/u/report.pdf</attached-file>'),
  ).toBe("read [report.pdf]")
})

test("an attached file's name is kept whole, even with characters the cleanup removes", () => {
  expect(plainText('<attached-file bytes="9">/f/u/my__report [Image #1].pdf</attached-file>')).toBe(
    "[my__report [Image #1].pdf]",
  )
})

test("a pasted text that quotes an attached-file block still reads as one pasted text", () => {
  const text = '<attached-file bytes="9">/tmp/report.pdf</attached-file> and more'
  const paste = `<pasted-text chars="${text.length}">\n${text}\n</pasted-text>`
  expect(plainText(`see ${paste} end`)).toBe("see [Pasted text] end")
})

test("a quote whose text holds its closing tag reads as one quote", () => {
  const text = "before </quoted-text> after"
  const quote = `<quoted-text chars="${text.length}" item="m1">\n${text}\n</quoted-text>`
  expect(plainText(`${quote}\nwhy?`)).toBe("[Quote] why?")
})
