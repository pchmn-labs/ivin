import { expect, test } from "vitest"
import { commandsOfUpdate, labelCommands } from "./agent-commands.ts"

const listed = (...names: string[]) =>
  commandsOfUpdate({
    update: {
      sessionUpdate: "available_commands_update",
      availableCommands: names.map((name, index) => ({ name, description: `${name} ${index}` })),
    },
  })!

const tags = (commands: ReturnType<typeof labelCommands>) =>
  commands.map(({ name, kind, source }) => `${name}:${kind}:${source}`)

test("a name found in a skill folder is a skill of that folder, and the project's wins over the home's", () => {
  const skills = {
    project: new Set(["launch-ivin", "tdd"]),
    user: new Set(["impeccable", "tdd"]),
  }

  expect(
    tags(labelCommands(listed("compact", "launch-ivin", "impeccable", "tdd"), skills)),
  ).toEqual([
    "compact:command:null",
    "launch-ivin:skill:project",
    "impeccable:skill:user",
    "tdd:skill:project",
  ])
})

test("a name listed twice shows once, as the agent's own command listed first", () => {
  const commands = labelCommands(listed("grill-me", "compact", "grill-me"), {
    project: new Set(),
    user: new Set(["grill-me"]),
  })

  expect(tags(commands)).toEqual(["grill-me:command:null", "compact:command:null"])
  expect(commands[0]!.description).toBe("grill-me 0")
})
