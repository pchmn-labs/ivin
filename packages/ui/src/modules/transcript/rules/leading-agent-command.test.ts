import { describe, expect, it } from "vitest"
import { leadingAgentCommand } from "./leading-agent-command.ts"

describe("leadingAgentCommand", () => {
  it("takes the first word when it starts with a slash", () => {
    expect(leadingAgentCommand("/prototype make a card")).toBe("/prototype")
    expect(leadingAgentCommand("/plugin:skill")).toBe("/plugin:skill")
  })

  it("ignores a slash that is not at the start or opens a path", () => {
    expect(leadingAgentCommand("run /prototype")).toBeNull()
    expect(leadingAgentCommand("/usr/bin/env is here")).toBeNull()
    expect(leadingAgentCommand("/ alone")).toBeNull()
  })
})
