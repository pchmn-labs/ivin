import { expect, test } from "vitest"
import { type AgentToolContribution, agentToolLabel, agentToolSummary } from "./agent-tool-call.ts"

const summary = { running: "using the browser", done: "used the browser" }
const tools: ReadonlyArray<AgentToolContribution> = [
  {
    pluginId: "browser",
    tool: "browser_navigate",
    words: {
      icon: "globe",
      label: ({ url }, succeeded) => `${succeeded ? "Went" : "Going"} to ${String(url)}`,
      summary,
    },
  },
]
const url = "a.test"
const labelOf = (name: string, input: unknown, status: "running" | "done" | "error" = "done") =>
  agentToolLabel({ name, input, status }, tools)?.label

test("a call reads the same whatever name the harness gives the tool", () => {
  expect([
    labelOf("mcp__ivin__browser_navigate", { url }),
    labelOf("ivin_browser_navigate", { url }),
    labelOf("call_mcp_tool", {
      ServerName: "ivin",
      ToolName: "browser_navigate",
      Arguments: { url },
    }),
  ]).toEqual(["Went to a.test", "Went to a.test", "Went to a.test"])
})

test("a call that runs or failed takes the present form", () => {
  expect(labelOf("ivin_browser_navigate", { url }, "running")).toBe("Going to a.test")
  expect(labelOf("ivin_browser_navigate", { url }, "error")).toBe("Going to a.test")
})

test("another server's tool, and one no plugin described, keep their name", () => {
  const others = [
    { name: "mcp__other__browser_navigate", input: { url } },
    { name: "browser_navigate", input: { url } },
    { name: "mcp__ivin__link", input: { url } },
    { name: "call_mcp_tool", input: { ServerName: "other", ToolName: "browser_navigate" } },
    { name: "call_mcp_tool", input: null },
  ]
  for (const call of others) {
    expect(agentToolLabel({ ...call, status: "done" }, tools)).toBeNull()
    expect(agentToolSummary(call, tools)).toBeNull()
  }
})
