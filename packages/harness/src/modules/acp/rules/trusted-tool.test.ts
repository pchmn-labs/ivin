import { expect, test } from "vitest"
import { asksForServerTool } from "./trusted-tool.ts"

const ivin = [{ name: "ivin", command: "ivin", args: ["mcp"], env: {} }]
const request = (toolCall: object) => ({ sessionId: "s", toolCall, options: [] })

test("a permission request for a tool of the server is recognised by each agent's naming", () => {
  expect(asksForServerTool(request({ title: "mcp__ivin__browser_click" }), ivin)).toBe(true)
  expect(asksForServerTool(request({ name: "ivin_browser_click", title: "Click" }), ivin)).toBe(
    true,
  )
  expect(asksForServerTool(request({ title: "browser_click (ivin MCP Server)" }), ivin)).toBe(true)
  expect(
    asksForServerTool(
      request({ title: "Click", _meta: { claudeCode: { toolName: "mcp__ivin__click" } } }),
      ivin,
    ),
  ).toBe(true)
})

test("another tool, or another server's, still asks", () => {
  expect(asksForServerTool(request({ title: "Bash", name: "bash" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ title: "mcp__ivinx__click" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ title: "mcp__ivin__click" }), [])).toBe(false)
})
