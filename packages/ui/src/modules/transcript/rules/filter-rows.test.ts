import { expect, test, vi } from "vitest"
import type { TranscriptRowDecision } from "@ivin/plugin-api/ui"
import { toolCall } from "../test-items.ts"
import { filterDecision } from "./filter-rows.ts"

test("hide wins over fold, and fold over show, whatever the order of the filters", () => {
  const show = () => "show" as const
  const fold = () => "fold" as const
  const hide = () => "hide" as const

  expect(filterDecision(toolCall(1), [show, fold])).toBe("fold")
  expect(filterDecision(toolCall(2), [fold, hide])).toBe("hide")
  expect(filterDecision(toolCall(3), [hide, fold])).toBe("hide")
})

test("the same filters run once per item, and again for a new version of it", () => {
  const filter = vi.fn((): TranscriptRowDecision => "fold")
  const filters = [filter]
  const item = toolCall(1)

  filterDecision(item, filters)
  filterDecision(item, filters)
  expect(filter).toHaveBeenCalledTimes(1)

  filterDecision({ ...item }, filters)
  expect(filter).toHaveBeenCalledTimes(2)
})
