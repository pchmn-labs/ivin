import { expect, test } from "vitest"
import { declaredPermissions } from "./declared-permissions.ts"

const none = { harness: [], exec: [], fetch: [], sessions: [], methods: [] }

test("lists each declared key with its values as the manifest writes them, and leaves out the empty ones", () => {
  expect(
    declaredPermissions({
      ...none,
      sessions: ["send"],
      exec: ["gh", "*"],
      fetch: ["*.github.com"],
    }),
  ).toEqual([
    { key: "exec", values: "gh, *" },
    { key: "fetch", values: "*.github.com" },
    { key: "sessions", values: "send" },
  ])
  expect(declaredPermissions(none)).toEqual([])
})

test("a protected method shows what it does, or its id alone when its plugin is missing", () => {
  expect(
    declaredPermissions(
      { ...none, methods: ["github.query", "gone.read"] },
      {
        "github.query": "Read GitHub",
      },
    ),
  ).toEqual([
    { key: "methods", values: "github.query: Read GitHub" },
    { key: "methods", values: "gone.read" },
  ])
})
