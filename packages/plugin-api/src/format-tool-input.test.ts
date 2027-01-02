import { expect, test } from "vitest"
import { formatToolInput } from "./format-tool-input.ts"

test.each([
  ["Bash", { command: "ls -la" }, "ls -la"],
  ["shell", { command: "echo hi", cwd: "/tmp" }, "echo hi"],
  ["bash", { command: "echo hi" }, "echo hi"],
  ["read", { filePath: "/a.ts", offset: 1 }, "/a.ts"],
  ["read", { path: "note.txt" }, "note.txt"],
  ["edit", { filePath: "/a.ts", oldString: "x", newString: "y" }, "/a.ts"],
  ["grep", { pattern: "foo", include: "*.ts" }, "foo"],
  ["webfetch", { url: "https://a.dev", format: "markdown" }, "https://a.dev"],
  ["task", { description: "Find it", prompt: "long" }, "Find it"],
  ["Skill", { skill: "implement", args: "#122" }, "/implement"],
  ["skill", { id: "implement" }, "/implement"],
  ["skill", { name: "/implement" }, "/implement"],
  ["Read", { file_path: "/a.ts" }, "/a.ts"],
  ["Edit", { file_path: "/a.ts", old_string: "x", new_string: "y" }, "/a.ts"],
  ["Write", { file_path: "/b.ts", content: "z" }, "/b.ts"],
  ["MultiEdit", { file_path: "/c.ts", edits: [] }, "/c.ts"],
  ["Grep", { pattern: "foo" }, "foo"],
  ["Glob", { pattern: "**/*.ts" }, "**/*.ts"],
  ["WebFetch", { url: "https://a.dev" }, "https://a.dev"],
  ["Task", { description: "Find it", prompt: "long" }, "Find it"],
])("%s shows its main argument", (name, input, expected) => {
  expect(formatToolInput(name, input)).toBe(expected)
})

test.each([
  ["Custom", { a: 1 }, 'Custom\n{\n  "a": 1\n}'],
  ["mcp__tracker__add_ticket", { a: 1 }, 'tracker: add_ticket\n{\n  "a": 1\n}'],
  [
    "call_mcp_tool",
    { Arguments: { a: 1 }, ServerName: "tracker", ToolName: "add_ticket" },
    'tracker: add_ticket\n{\n  "a": 1\n}',
  ],
  ["call_mcp_tool", { Arguments: {}, ServerName: "tracker", ToolName: "list" }, "tracker: list"],
  [
    "call_mcp_tool",
    { ServerName: "tracker", ToolName: "list" },
    'call_mcp_tool\n{\n  "ServerName": "tracker",\n  "ToolName": "list"\n}',
  ],
  ["execute", { code: "// read\nremove()" }, "execute\n// read\nremove()"],
  ["Bash", {}, "Bash"],
  ["Bash", undefined, "Bash"],
])("%s without a main argument shows its name, then its arguments", (name, input, expected) => {
  expect(formatToolInput(name, input)).toBe(expected)
})
