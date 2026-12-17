import type { ToolCallItem } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { SHORT_TEXT_LIMIT, shortenItem } from "./shorten-tool-call.ts"

const base = {
  id: "i0",
  sessionId: "s1",
  position: 0,
  at: 0,
  type: "tool_call",
  toolCallId: "t0",
  kind: "edit",
  output: null,
} as const

const stringsOf = (value: unknown, found: string[] = []): string[] => {
  if (typeof value === "string") found.push(value)
  else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, found)
  else if (typeof value === "object" && value !== null) {
    for (const entry of Object.values(value)) stringsOf(entry, found)
  }
  return found
}

test("one input budget covers every field and array entry, and each cut field says it can be read whole", () => {
  const edit = { old_string: "a".repeat(2000), new_string: "b".repeat(2000) }
  const item: ToolCallItem = {
    ...base,
    name: "MultiEdit",
    status: "done",
    input: { file_path: "/a.ts", edits: Array.from({ length: 100 }, () => edit) },
  }
  const short = shortenItem(item) as ToolCallItem
  expect(stringsOf(short.input).reduce((sum, text) => sum + text.length, 0)).toBe(SHORT_TEXT_LIMIT)
  expect(short.inputSizes).toHaveLength(198)
  expect(short.inputSizes).toContainEqual({
    path: "edits.1.old_string",
    size: edit.old_string.length,
  })
  expect(short.inputSizes).toContainEqual({
    path: "edits.1.new_string",
    size: edit.new_string.length,
  })
  expect((short.input as { edits: Array<{ new_string: string }> }).edits[1]!.new_string).toBe("")
  expect(stringsOf(item.input).reduce((sum, text) => sum + text.length, 0)).toBe(400_005)
})

test("a short field after a long one is kept whole", () => {
  const item: ToolCallItem = {
    ...base,
    name: "write",
    status: "done",
    input: { content: "x".repeat(10_000), filePath: "/w/a.ts" },
  }
  const short = shortenItem(item) as ToolCallItem
  expect(short.input).toEqual({
    content: "x".repeat(SHORT_TEXT_LIMIT - "/w/a.ts".length),
    filePath: "/w/a.ts",
  })
  expect(short.inputSizes).toEqual([{ path: "content", size: 10_000 }])
})

test("a running tool call keeps its whole input", () => {
  const item: ToolCallItem = {
    ...base,
    name: "Bash",
    kind: "command",
    status: "running",
    input: { command: "x".repeat(10_000) },
  }
  const short = shortenItem(item) as ToolCallItem
  expect(short).toBe(item)
  expect(short.inputSizes).toBeUndefined()
})
