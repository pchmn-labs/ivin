import { expect, test } from "vitest"
import { groupClosePrompt } from "./group-close-prompt.ts"

const idle = { sessionTitle: "Idle", stopsAgent: false, unsaved: [], busyTerminals: [] }

test("a group with nothing to lose asks nothing", () => {
  expect(groupClosePrompt({ name: "Checkout" }, [idle], [])).toBeNull()
})

test("one prompt lists the agents, the terminals, the files and the pages of every tab", () => {
  const prompt = groupClosePrompt(
    { name: "Checkout" },
    [
      idle,
      { ...idle, sessionTitle: "Working", stopsAgent: true, unsaved: ["src/a.ts"] },
      { ...idle, busyTerminals: ["vite"] },
    ],
    ["Board"],
  )
  expect(prompt?.title).toBe("Close “Checkout” and stop 1 agent and 1 terminal?")
  expect(prompt?.lists.map(({ items }) => items)).toEqual([
    ["Working"],
    ["vite"],
    ["a.ts"],
    ["Board"],
  ])
  expect(prompt?.confirm).toBe("Close without saving")
})
