import { expect, test } from "vitest"
import { sessionEffort } from "./tui-effort.ts"

const MODEL = "openrouter/google/gemini-4-neon"
const state = (variant: unknown) => JSON.stringify({ recent: [], variant })

test("Default runs on the effort the TUI keeps for the model", () => {
  expect(sessionEffort("default", state({ [MODEL]: "medium" }), MODEL)).toBe("medium")
})

test("an effort the user picked wins over the TUI's", () => {
  expect(sessionEffort("high", state({ [MODEL]: "medium" }), MODEL)).toBe("high")
})

test("Default stays Default when the TUI keeps no effort for the model or its file is unusable", () => {
  const states = [
    state({ "openrouter/other": "medium" }),
    state({ [MODEL]: 3 }),
    state("medium"),
    "{not json",
    null,
  ]
  for (const tuiState of states) expect(sessionEffort("default", tuiState, MODEL)).toBe("default")
})
