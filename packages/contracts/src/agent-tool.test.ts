import { expect, test } from "vitest"
import { agentToolNames } from "./agent-tool.ts"

const tool = (method: string) => ({
  method,
  plugin: "p",
  description: null,
  args: {},
  agentTool: true,
})

test("methods whose MCP names collide each keep a name of their own, the same whatever their order", () => {
  const names = (methods: ReturnType<typeof tool>[]) =>
    [...agentToolNames(methods)].map(([name, { method }]) => [name, method])
  const expected = [
    ["p_a_b", "p.a.b"],
    ["p_a_b_2", "p.a_b"],
  ]
  expect(names([tool("p.a.b"), tool("p.a_b")])).toEqual(expected)
  expect(names([tool("p.a_b"), tool("p.a.b")])).toEqual(expected)
})

test("a method not marked as an agent tool is no tool, and a name stays within 64 characters", () => {
  const long = `p.${"x".repeat(80)}`
  const names = [
    ...agentToolNames([
      { ...tool("p.plain"), agentTool: false },
      tool(long),
      tool(`${long}y`),
    ]).keys(),
  ]
  expect(names).toHaveLength(2)
  expect(names.every((name) => name.length <= 64)).toBe(true)
  expect(new Set(names).size).toBe(2)
})

test("a method named like a built-in tool gets a number instead of its name", () => {
  expect([...agentToolNames([tool("link"), tool("rename.session")]).keys()]).toEqual([
    "link_2",
    "rename_session_2",
  ])
})
