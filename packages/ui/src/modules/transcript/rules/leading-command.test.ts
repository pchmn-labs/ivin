import { describe, expect, it } from "vitest"
import { leadingCommand } from "./leading-command.ts"

describe("leadingCommand", () => {
  it("takes the first word when it starts with a slash", () => {
    expect(leadingCommand("/prototype make a card")).toBe("/prototype")
    expect(leadingCommand("/plugin:skill")).toBe("/plugin:skill")
  })

  it("ignores a slash that is not at the start or opens a path", () => {
    expect(leadingCommand("run /prototype")).toBeNull()
    expect(leadingCommand("/usr/bin/env is here")).toBeNull()
    expect(leadingCommand("/ alone")).toBeNull()
  })
})
