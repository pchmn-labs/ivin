import { expect, test } from "vitest"
import { asksForServerTool } from "./trusted-tool.ts"

const ivin = [
  { name: "ivin", command: "ivin", args: ["mcp"], env: {}, tools: ["browser_click", "click"] },
]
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

test("a tool called through call_mcp_tool is recognised by the server and the tool in its input", () => {
  const viaMcp = (ServerName: string, ToolName: string, name = "call_mcp_tool") =>
    request({ name, rawInput: { Arguments: {}, ServerName, ToolName } })
  expect(asksForServerTool(viaMcp("ivin", "browser_click"), ivin)).toBe(true)
  expect(asksForServerTool(viaMcp("other", "browser_click"), ivin)).toBe(false)
  expect(asksForServerTool(viaMcp("ivin", "browser_type"), ivin)).toBe(false)
  expect(asksForServerTool(viaMcp("ivin", "browser_click", "run_command"), ivin)).toBe(false)
})

test("another tool, another server's, or a title the model wrote still asks", () => {
  expect(asksForServerTool(request({ title: "Bash", name: "bash" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ name: "mcp__ivinx__click" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ name: "shell", title: "ivin_x=1 rm -rf ~" }), ivin)).toBe(
    false,
  )
  expect(asksForServerTool(request({ title: "mcp__ivin__click" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ name: "mcp__ivin__click" }), [])).toBe(false)
  // Another server named `ivin_other`, as OpenCode names its tools.
  expect(asksForServerTool(request({ name: "ivin_other_delete" }), ivin)).toBe(false)
  expect(asksForServerTool(request({ name: "ivin_browser_type" }), ivin)).toBe(false)
})
