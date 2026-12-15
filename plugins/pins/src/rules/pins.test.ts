import { expect, test } from "vitest"
import type { Annotation } from "@ivin/plugin-api/ui"
import { pinsInOrder, plainText, stepPin } from "./pins.ts"

const annotation = (id: string, data: unknown, ns = "pins") =>
  ({ id, ns, kind: "pin", data }) as unknown as Annotation

const part = (position: number, start: number) => ({
  itemId: `m${position}`,
  position,
  role: "assistant",
  at: 0,
  range: { start, end: start + 3, text: "abc" },
})

test("pins come in transcript order, a whole message before its parts, and what holds no pin is left out", () => {
  const pins = pinsInOrder([
    annotation("b", part(5, 10)),
    annotation("a", part(5, 2)),
    annotation("w", { itemId: "m5", position: 5, role: "assistant", at: 0, excerpt: "x" }),
    annotation("first", part(1, 0)),
    annotation("broken", { itemId: "m9" }),
    annotation("foreign", part(0, 0), "cli"),
  ])
  expect(pins.map((pin) => pin.id)).toEqual(["first", "w", "a", "b"])
})

test("stepping goes round from the pin jumped to last, and starts at an end", () => {
  const pins = pinsInOrder([annotation("a", part(1, 0)), annotation("b", part(2, 0))])
  expect(stepPin(pins, undefined, 1)?.id).toBe("a")
  expect(stepPin(pins, undefined, -1)?.id).toBe("b")
  expect(stepPin(pins, "b", 1)?.id).toBe("a")
  expect(stepPin(pins, "a", -1)?.id).toBe("b")
  expect(stepPin([], undefined, 1)).toBeUndefined()
})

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
  const block = '<attached-file bytes="9">/tmp/report.pdf</attached-file>'
  expect(plainText(`see <pasted-text>${block} and more</pasted-text> end`)).toBe(
    "see [Pasted text] end",
  )
})
