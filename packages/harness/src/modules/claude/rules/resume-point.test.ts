import { expect, test } from "vitest"
import { resumePoint } from "./resume-point.ts"

const line = (uuid: string | null, parentUuid: string | null, type: string) =>
  JSON.stringify({ type, uuid, parentUuid })

// Two turns as Claude Code writes them: the prompt, attachments, the answer, the turn's system line.
const twoTurns = [
  line(null, null, "queue-operation"),
  line("p1", null, "user"),
  line("a1", "p1", "attachment"),
  line("r1", "a1", "assistant"),
  line("s1", "r1", "system"),
  line("p2", "s1", "user"),
  line("a2", "p2", "attachment"),
  line("r2", "a2", "assistant"),
].join("\n")

test("dropping a turn resumes at the last assistant line before its prompt", () => {
  expect(resumePoint(twoTurns, "p2")).toEqual({ type: "at", messageId: "r1" })
})

test("dropping the first turn starts a fresh conversation", () => {
  expect(resumePoint(twoTurns, "p1")).toEqual({ type: "fresh" })
})

test("a prompt the file does not hold leaves the conversation as it is", () => {
  expect(resumePoint(twoTurns, "unknown")).toEqual({ type: "as_is" })
})

test("a turn after one dropped before resumes on the branch its prompt continues", () => {
  const rewound = [twoTurns, line("p3", "r1", "user"), line("r3", "p3", "assistant")].join("\n")
  const next = [rewound, line("p4", "r3", "user")].join("\n")
  expect(resumePoint(next, "p4")).toEqual({ type: "at", messageId: "r3" })
})

test("a prompt whose chain was cut before any assistant line is kept", () => {
  const compacted = [twoTurns, line("b", null, "system"), line("p3", "b", "user")].join("\n")
  expect(resumePoint(compacted, "p3")).toEqual({ type: "as_is" })
})

test("a line that is not JSON is skipped", () => {
  expect(resumePoint(`{oops\n${twoTurns}`, "p2")).toEqual({ type: "at", messageId: "r1" })
})
