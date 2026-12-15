import { expect, test } from "vitest"
import { continuationText, folderInPage, historyText } from "./continuation.ts"

const chunk = (sessionUpdate: string, text: string) => ({
  sessionUpdate,
  content: { type: "text", text },
})

test("the history joins each side's chunks and leaves out thinking and tool calls", () => {
  expect(
    historyText([
      chunk("user_message_chunk", "fix the "),
      chunk("user_message_chunk", "test"),
      chunk("agent_thought_chunk", "hmm"),
      { sessionUpdate: "tool_call", toolCallId: "t1" },
      chunk("agent_message_chunk", "Done."),
    ]),
  ).toBe("User: fix the test\n\nAgent: Done.")
})

test("a long history keeps its end", () => {
  const history = historyText([chunk("agent_message_chunk", `${"a".repeat(50_000)}END`)])

  expect(history.startsWith("…")).toBe(true)
  expect(history.endsWith("END")).toBe(true)
  expect(history.length).toBeLessThan(41_000)
})

test("a session/list page gives the session's folder, or the next page's cursor", () => {
  const page = { sessions: [{ sessionId: "a", cwd: "/old" }], nextCursor: "c2" }

  expect(folderInPage(page, "a")).toEqual({ folder: "/old" })
  expect(folderInPage(page, "b")).toEqual({ next: "c2" })
  expect(folderInPage({ sessions: [] }, "b")).toEqual({ next: null })
})

test("the continuation names the previous session, both folders and the history", () => {
  const text = continuationText({
    previousSessionId: "s1",
    from: "/old",
    to: "/new",
    history: "User: hi",
  })

  expect(text).toContain("session s1, which ran in /old")
  expect(text).toContain("now happens in /new")
  expect(text).toContain("<previous-conversation>\nUser: hi\n</previous-conversation>")
})
