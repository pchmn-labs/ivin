import { expect, test } from "vitest"
import { agentCommandTag } from "./agent-command-tag.ts"

test("a command of the harness is a command, and a skill says where it comes from", () => {
  expect(agentCommandTag(null)).toBe("Command")
  expect(agentCommandTag("project")).toBe("Project skill")
  expect(agentCommandTag("built-in")).toBe("Built-in skill")
})
