import { expect, test } from "vitest"
import type { TranscriptSelectionPart } from "@ivin/plugin-api/ui"
import { quoteOfSelection } from "./quote-of-selection.ts"

const part = (itemId: string): TranscriptSelectionPart => ({
  itemId,
  position: 1,
  role: "assistant",
  start: 3,
  end: 9,
  text: "onetwo",
})

test("a selection inside one message keeps where it stands and the browser's line breaks", () => {
  expect(
    quoteOfSelection({
      sessionId: "s1",
      text: "one\n\ntwo",
      itemIds: ["m1"],
      parts: [part("m1")],
    }),
  ).toEqual({
    itemId: "m1",
    role: "assistant",
    text: "one\n\ntwo",
    range: { start: 3, end: 9 },
  })
})

test("a selection across messages, or reaching into a tool call, is one quote of its first item", () => {
  const selection = { sessionId: "s1", text: "all of it" }
  expect(
    quoteOfSelection({
      ...selection,
      itemIds: ["m1", "m2"],
      parts: [part("m1"), part("m2")],
    }),
  ).toEqual({ itemId: "m1", text: "all of it" })
  expect(quoteOfSelection({ ...selection, itemIds: ["t1", "m2"], parts: [part("m2")] })).toEqual({
    itemId: "t1",
    text: "all of it",
  })
})
