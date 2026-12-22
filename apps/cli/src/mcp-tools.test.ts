import { expect, test } from "vitest"
import { contentOf, instructionsOf, toolsOf } from "./mcp-tools.ts"

test("only the methods marked as agent tools become tools, named as MCP allows", () => {
  const tools = toolsOf([
    {
      method: "browser.click",
      plugin: "browser",
      description: "Clicks",
      args: { type: "object" },
      agentTool: true,
    },
    {
      method: "browser.reload",
      plugin: "browser",
      description: null,
      args: { type: "object" },
      agentTool: false,
    },
  ])
  expect([...tools.keys()]).toEqual(["browser_click"])
  expect(tools.get("browser_click")).toEqual({
    method: "browser.click",
    tool: { name: "browser_click", description: "Clicks", inputSchema: { type: "object" } },
  })
})

test("a result reaches the model as text, as its own parts, or as JSON", () => {
  expect(contentOf("done")).toEqual([{ type: "text", text: "done" }])
  const parts = [
    { type: "text", text: "the page" },
    { type: "image", data: "aGk=", mimeType: "image/png" },
  ]
  expect(contentOf({ content: parts })).toEqual(parts)
  expect(contentOf({ content: [{ type: "video" }] })).toEqual([
    { type: "text", text: '{"content":[{"type":"video"}]}' },
  ])
  expect(contentOf({ content: [] })).toEqual([])
  expect(contentOf(null)).toEqual([{ type: "text", text: "null" }])
})

test("instructions mention browser tools only when they are available", () => {
  expect(instructionsOf(new Map())).not.toContain("browser_*")
  const withBrowser = instructionsOf(new Map([["browser_new_page", {}]]))
  expect(withBrowser).toContain("browser_*")
  expect(withBrowser).toContain("browser_new_page")
})
