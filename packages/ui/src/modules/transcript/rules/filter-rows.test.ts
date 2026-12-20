import { describe, expect, test } from "vitest"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { message as messageItem, toolCall as toolCallItem } from "../test-items.ts"
import { filterDecision, foldedRowSummary } from "./filter-rows.ts"

const toolCall = toolCallItem(3)

const thinking: TranscriptItem = {
  id: "t1",
  sessionId: "s1",
  position: 2,
  at: 0,
  type: "thinking",
  text: "**Plan**\nDo the thing.",
}

describe("filterDecision", () => {
  const message = messageItem(1, "First line\nSecond line")

  test("returns show when no filters are active", () => {
    expect(filterDecision(message, [])).toBe("show")
  })

  test("combines multiple filters with hide > fold > show", () => {
    const show = () => "show" as const
    const fold = () => "fold" as const
    const hide = () => "hide" as const

    expect(filterDecision(toolCall, [show, fold])).toBe("fold")
    expect(filterDecision(toolCall, [fold, hide])).toBe("hide")
    expect(filterDecision(toolCall, [hide, fold])).toBe("hide")
  })
})

describe("foldedRowSummary", () => {
  test("summarises each item kind into one line", () => {
    expect(foldedRowSummary(toolCall)).toBe("Bash")
    expect(foldedRowSummary(thinking)).toBe("Plan")
    expect(foldedRowSummary(messageItem(1, "First line\nSecond line"))).toBe("First line")
  })
})
