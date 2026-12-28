import { expect, it } from "vitest"
import { waitingTone } from "./waiting-tone.ts"

const approval = { status: "waiting", waitingFor: "approval" } as const
const question = { status: "waiting", waitingFor: "question" } as const
const working = { status: "working", waitingFor: null } as const

it("says question only when no waiting session needs an approval", () => {
  expect(waitingTone([working])).toBeUndefined()
  expect(waitingTone([working, question])).toBe("question")
  expect(waitingTone([question, approval])).toBe("attention")
})
