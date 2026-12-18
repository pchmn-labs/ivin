import { expect, test } from "vitest"
import { asksForServerTool } from "./trusted-tool.ts"

const ivin = [{ name: "ivin", command: "ivin", args: ["mcp"], env: {} }]
const request = (toolCall: object) => ({ sessionId: "s", toolCall, options: [] })

test("a permission request for a tool of the server is recognised by the tool's name", () => {
  expect(asksForServerTool(request({ name: "ivin_browser_click", title: "Click" }), ivin)).toBe(
    true,
  )
  expect(
    asksForServerTool(
      request({ title: "Click", _meta: { claudeCode: { toolName: "mcp__ivin__click" } } }),
      ivin,
    ),
  ).toBe(true)
})

test("another tool, another server's, or a title the model wrote still asks", () => {
  expect(asksForServerTool(request({ title: "Bash", name: "bash" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ name: "mcp__ivinx__click" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ name: "shell", title: "ivin_x=1 rm -rf ~" }), ivin)).toBe(
    false,
  )
  expect(asksForServerTool(request({ title: "mcp__ivin__click" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ name: "mcp__ivin__click" }), [])).toBe(false)
})
