import { expect, test } from "vitest"
import { ownCompactions } from "./compaction-steps.ts"

const step = (type: string, fields: Record<string, unknown> = {}) =>
  JSON.stringify({ type, status: "DONE", ...fields })
const userInput = (request: string) =>
  step("USER_INPUT", { content: `<USER_REQUEST>\n${request}\n</USER_REQUEST>` })
const checkpoint = step("CHECKPOINT", {
  input_tokens: 4088,
  cache_read_tokens: 492_838,
  content: "# Resuming from a compaction\n",
})

test("a checkpoint after the model answered is a compaction of the agent's own, sized by what it summarised", () => {
  const compactionOf = ownCompactions()
  const found = [userInput("fix it"), step("PLANNER_RESPONSE"), checkpoint].map(compactionOf)
  expect(found).toEqual([null, null, { beforeTokens: 496_926 }])
})

test("the checkpoint of a /compact the user sent is not one of the agent's own, even after a system message", () => {
  const compactionOf = ownCompactions()
  const found = [userInput("/compact"), step("SYSTEM_MESSAGE"), checkpoint, checkpoint].map(
    compactionOf,
  )
  expect(found).toEqual([null, null, null, { beforeTokens: 496_926 }])
})
