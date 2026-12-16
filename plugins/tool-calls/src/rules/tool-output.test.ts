import { expect, test } from "vitest"
import { filePathArgument, mainArgument, prettyInput } from "./tool-output.ts"

test.each([
  ["Bash", { command: "ls -la" }, "ls -la"],
  ["shell", { command: "echo hi", cwd: "/tmp" }, "echo hi"],
  ["bash", { command: "echo hi" }, "echo hi"],
  ["read", { filePath: "/a.ts", offset: 1 }, "/a.ts"],
  ["read", { path: "note.txt" }, "note.txt"],
  ["edit", { filePath: "/a.ts", oldString: "x", newString: "y" }, "/a.ts"],
  ["write", { filePath: "/b.ts", content: "z" }, "/b.ts"],
  ["grep", { pattern: "foo", include: "*.ts" }, "foo"],
  ["glob", { pattern: "**/*.ts" }, "**/*.ts"],
  ["list", { path: "src" }, "src"],
  ["webfetch", { url: "https://a.dev", format: "markdown" }, "https://a.dev"],
  ["websearch", { query: "effect schema" }, "effect schema"],
  ["task", { description: "Find it", prompt: "long" }, "Find it"],
  ["subagent", { agent: "general", description: "Review it", prompt: "long" }, "Review it"],
  ["skill", { name: "implement" }, "/implement"],
  ["skill", { id: "implement" }, "/implement"],
  ["edit", { path: "src/a.ts", oldString: "x", newString: "y" }, "src/a.ts"],
  ["Read", { file_path: "/a.ts" }, "/a.ts"],
  ["Edit", { file_path: "/a.ts", old_string: "x", new_string: "y" }, "/a.ts"],
  ["MultiEdit", { file_path: "/c.ts", edits: [] }, "/c.ts"],
  ["Grep", { pattern: "foo" }, "foo"],
  ["Glob", { pattern: "**/*.ts" }, "**/*.ts"],
  ["WebFetch", { url: "https://a.dev" }, "https://a.dev"],
  ["Task", { description: "Find it", prompt: "long" }, "Find it"],
  ["Agent", { description: "Build the server", prompt: "long" }, "Build the server"],
  ["Skill", { skill: "implement" }, "/implement"],
  ["Skill", { skill: "implement", args: "#122" }, "/implement #122"],
  ["Skill", { skill: "/implement" }, "/implement"],
])("%s shows its main argument", (name, input, expected) => {
  expect(mainArgument(name, input)).toBe(expected)
})

test("an unknown tool or a missing argument has no main argument", () => {
  expect(mainArgument("Custom", { a: 1 })).toBeNull()
  expect(mainArgument("Bash", {})).toBeNull()
  expect(mainArgument("Bash", undefined)).toBeNull()
  expect(mainArgument("Skill", { args: "#122" })).toBeNull()
})

test("the full input is indented JSON", () => {
  expect(prettyInput({ a: 1 })).toBe('{\n  "a": 1\n}')
  expect(prettyInput(undefined)).toBe("")
})

test("a tool that reads or writes a file names it as a path, any other tool does not", () => {
  expect(filePathArgument("Read", { file_path: "/a.ts" })).toBe("/a.ts")
  expect(filePathArgument("Edit", { file_path: "src/a.ts" })).toBe("src/a.ts")
  expect(filePathArgument("Write", { file_path: "/b.ts" })).toBe("/b.ts")
  expect(filePathArgument("MultiEdit", { file_path: "/c.ts" })).toBe("/c.ts")
  expect(filePathArgument("Bash", { command: "cat a.ts" })).toBeNull()
  expect(filePathArgument("Read", {})).toBeNull()
  expect(filePathArgument("read", { filePath: "/a.ts" })).toBe("/a.ts")
  expect(filePathArgument("list", { path: "src" })).toBeNull()
})
