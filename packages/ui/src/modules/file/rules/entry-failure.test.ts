import { EntryNotChanged } from "@ivin/contracts/file"
import { expect, test } from "vitest"
import { entryFailure } from "./entry-failure.ts"

const refused = (path: string, reason: EntryNotChanged["reason"]) =>
  new EntryNotChanged({ sessionId: "s", path, reason })

test("a move within one folder is a rename, and across folders a move", () => {
  const error = refused("src/b.ts", "unwritable")
  expect(entryFailure(error, { kind: "move", from: "src/a.ts", to: "src/b.ts" }).text).toBe(
    "Couldn't rename “a.ts”: ivin has no permission to write there.",
  )
  expect(entryFailure(error, { kind: "move", from: "src/a.ts", to: "lib/a.ts" }).text).toBe(
    "Couldn't move “a.ts”: ivin has no permission to write there.",
  )
})

test("a taken name names the folder that holds it, and cannot be retried", () => {
  expect(
    entryFailure(refused("src/a.ts", "exists"), { kind: "copy", from: "a.ts", to: "src/a.ts" }),
  ).toEqual({ text: "“a.ts” already exists in “src”.", retryable: false })
  expect(
    entryFailure(refused("a.ts", "exists"), { kind: "create", path: "a.ts", entry: "file" }).text,
  ).toBe("“a.ts” already exists in the working folder.")
})

test("an unknown failure can be retried", () => {
  expect(
    entryFailure(new Error("socket closed"), { kind: "create", path: "x", entry: "folder" }),
  ).toEqual({
    text: "Couldn't create “x”. Retry.",
    retryable: true,
  })
})
