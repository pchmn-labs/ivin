import { expect, test } from "vitest"
import { formatAxTree, type AxNode } from "./ax-tree.ts"

test("formatAxTree renders hierarchy, assigns refs to interactive and named elements, and skips ignored/generic wrappers", () => {
  const nodes: AxNode[] = [
    {
      nodeId: "1",
      role: { value: "RootWebArea" },
      name: { value: "Sign in" },
      childIds: ["2", "3"],
      backendDOMNodeId: 10,
    },
    {
      nodeId: "2",
      role: { value: "generic" },
      childIds: ["4", "5"],
      backendDOMNodeId: 11,
    },
    {
      nodeId: "3",
      ignored: true,
      role: { value: "button" },
      name: { value: "Hidden" },
      backendDOMNodeId: 12,
    },
    {
      nodeId: "4",
      role: { value: "textbox" },
      name: { value: "Email" },
      value: { value: "ada@example.com" },
      properties: [{ name: "required", value: { value: true } }],
      backendDOMNodeId: 42,
    },
    {
      nodeId: "5",
      role: { value: "button" },
      name: { value: "Submit" },
      properties: [{ name: "disabled", value: { value: false } }],
      backendDOMNodeId: 99,
    },
  ]

  const { text, refs } = formatAxTree(nodes)

  expect(text).toBe(
    [
      'RootWebArea "Sign in"',
      '  textbox [e1] "Email" value="ada@example.com" (required)',
      '  button [e2] "Submit"',
    ].join("\n"),
  )
  expect(refs.get("e1")?.nodeId).toBe(42)
  expect(refs.get("e2")?.nodeId).toBe(99)
  expect(refs.size).toBe(2)
})
