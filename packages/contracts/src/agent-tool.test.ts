import { expect, test } from "vitest"
import { agentToolNames } from "./agent-tool.ts"

const tool = (command: string) => ({ command, plugin: "p", description: null, input: {} })

test("commands whose MCP names collide each keep a name of their own, the same whatever their order", () => {
  const names = (commands: ReturnType<typeof tool>[]) =>
    [...agentToolNames(commands)].map(([name, { command }]) => [name, command])
  const expected = [
    ["p_a_b", "p.a.b"],
    ["p_a_b_2", "p.a_b"],
  ]
  expect(names([tool("p.a.b"), tool("p.a_b")])).toEqual(expected)
  expect(names([tool("p.a_b"), tool("p.a.b")])).toEqual(expected)
})

test("a command with no input schema is no tool, and a name stays within 64 characters", () => {
  const long = `p.${"x".repeat(80)}`
  const names = [
    ...agentToolNames([
      { command: "p.plain", plugin: "p", description: null },
      tool(long),
      tool(`${long}y`),
    ]).keys(),
  ]
  expect(names).toHaveLength(2)
  expect(names.every((name) => name.length <= 64)).toBe(true)
  expect(new Set(names).size).toBe(2)
})

test("a command named like a built-in tool gets a number instead of its name", () => {
  expect([...agentToolNames([tool("link"), tool("rename.session")]).keys()]).toEqual([
    "link_2",
    "rename_session_2",
  ])
})
