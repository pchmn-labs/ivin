import { expect, test } from "vitest"
import { syncCommands } from "./command-sync.ts"

const entry = (id: string, title = id, appName = "Demo") => ({ id, title, appName })

test("a command that appears is added, one that disappears is removed", () => {
  expect(syncCommands([entry("app.demo.a")], [entry("app.demo.b")])).toEqual({
    added: [entry("app.demo.b")],
    changed: [],
    removed: ["app.demo.a"],
  })
})

test("a command with another title is changed, not added", () => {
  expect(syncCommands([entry("app.demo.a", "Old")], [entry("app.demo.a", "New")])).toEqual({
    added: [],
    changed: [entry("app.demo.a", "New")],
    removed: [],
  })
})

test("an unchanged list changes nothing", () => {
  const list = [entry("app.demo.a"), entry("app.demo.b")]
  expect(syncCommands(list, list)).toEqual({ added: [], changed: [], removed: [] })
})
