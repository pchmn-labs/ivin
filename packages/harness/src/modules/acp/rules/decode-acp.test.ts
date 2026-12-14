import { expect, test } from "vitest"
import { decodeAcpLines } from "./decode-acp.ts"

const line = (from: "client" | "agent", message: object) =>
  JSON.stringify({ from, message: { jsonrpc: "2.0", ...message } })
const update = (update: object) =>
  line("agent", { method: "session/update", params: { sessionId: "s", update } })

test("a call's result keeps the output an earlier update carried when a later one only completes it", () => {
  const outputs = decodeAcpLines(
    [
      line("client", { id: 1, method: "session/prompt", params: { sessionId: "s", prompt: [] } }),
      update({
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        title: "ls",
        kind: "execute",
        status: "pending",
      }),
      update({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "in_progress",
        rawInput: { command: "ls" },
        content: [{ type: "content", content: { type: "text", text: "a.txt\n" } }],
      }),
      update({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" }),
      line("agent", { id: 1, result: { stopReason: "end_turn" } }),
    ].join("\n"),
  )

  expect(outputs.find((o) => o.type === "tool_result")).toMatchObject({
    toolCallId: "t1",
    output: "a.txt\n",
    isError: false,
  })
})
