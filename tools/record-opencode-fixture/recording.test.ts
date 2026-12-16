import { expect, test } from "vitest"
import { parseRecording, redactMessage } from "./recording.ts"

test("a recording reads its steps in order, each with the wait before it", () => {
  expect(
    parseRecording(["slow", "--send", "go", "--wait", "6000ms", "--interrupt", "--allow", "shell"]),
  ).toMatchObject({
    name: "slow",
    steps: [
      { wait: null, action: { type: "send", text: "go" } },
      { wait: { ms: 6000 }, action: { type: "interrupt" } },
    ],
    allow: ["shell"],
    permissionMode: "manual",
  })
  expect(parseRecording(["no-message", "--interrupt"])).toEqual(expect.any(String))
})

test("a wait after the last step holds the run open", () => {
  expect(parseRecording(["late", "--send", "go", "--wait", "agent_message_chunk"])).toMatchObject({
    steps: [{ wait: null, action: { type: "send", text: "go" } }],
    after: { update: "agent_message_chunk" },
  })
})

test("a fixture keeps no home or recording folder, no model but the current one, and no command list", () => {
  const answer = {
    id: 1,
    result: {
      configOptions: [
        {
          id: "model",
          category: "model",
          currentValue: "a/one",
          options: [
            { value: "a/one", name: "One" },
            { value: "private-provider/two", name: "Two" },
          ],
        },
      ],
      cwd: "/Users/someone/project",
      folder: "/var/t/ivin-record-x/note.txt",
    },
  }
  const commands = {
    method: "session/update",
    params: { update: { sessionUpdate: "available_commands_update", availableCommands: [] } },
  }

  expect(
    redactMessage(answer, { home: "/Users/someone", folders: ["/var/t/ivin-record-x"] }),
  ).toEqual({
    id: 1,
    result: {
      configOptions: [
        {
          id: "model",
          category: "model",
          currentValue: "a/one",
          options: [{ value: "a/one", name: "One" }],
        },
      ],
      cwd: "~/project",
      folder: "/tmp/ivin-record/note.txt",
    },
  })
  expect(redactMessage(commands, { home: "/Users/someone", folders: [] })).toBeNull()
})
