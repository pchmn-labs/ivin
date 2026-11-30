import { expect, test } from "vitest"
import { closePrompt, needsClosePrompt, type TabClosing } from "./close-prompt.ts"

const quiet: TabClosing = { sessionTitle: "Fix", stopsAgent: false, unsaved: [], busyTerminals: [] }

test("a close asks when it stops the agent, loses edits or stops a busy terminal", () => {
  expect(needsClosePrompt(quiet)).toBe(false)
  expect(needsClosePrompt({ ...quiet, stopsAgent: true })).toBe(true)
  expect(needsClosePrompt({ ...quiet, unsaved: ["/w/a.ts"] })).toBe(true)
  expect(needsClosePrompt({ ...quiet, busyTerminals: ["vite"] })).toBe(true)
})

test.each([
  ["alone", {}],
  ["with the agent", { stopsAgent: true }],
  ["with unsaved files", { unsaved: ["/w/a.ts"], stopsAgent: true }],
])("the busy terminals are listed %s", (_, change) => {
  const { lists } = closePrompt({ ...quiet, ...change, busyTerminals: ["vite", "vitest"] })
  expect(lists.map((list) => list.items)).toEqual([["vite", "vitest"]])
})

test("with no busy terminal, nothing is listed", () => {
  expect(closePrompt({ ...quiet, stopsAgent: true }).lists).toEqual([])
})
