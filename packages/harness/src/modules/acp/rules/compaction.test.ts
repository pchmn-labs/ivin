import { expect, test } from "vitest"
import { asksToCompact } from "./compaction.ts"

const text = (value: string, audience?: string[]) => ({
  type: "text",
  text: value,
  ...(audience === undefined ? {} : { annotations: { audience } }),
})

test("only a prompt whose one written block is /compact asks to compact", () => {
  expect(asksToCompact({ prompt: [text(" /compact ")] })).toBe(true)
  expect(asksToCompact({ prompt: [text("/compact keep the plan")] })).toBe(true)
  expect(asksToCompact({ prompt: [text("History…", ["assistant"]), text("/compact")] })).toBe(true)
  expect(asksToCompact({ prompt: [text("/compact"), text("and then?")] })).toBe(false)
  expect(asksToCompact({ prompt: [text("/compacted")] })).toBe(false)
  expect(asksToCompact({ prompt: [text("please /compact")] })).toBe(false)
})
