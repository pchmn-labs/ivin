import { expect, test } from "vitest"
import { FILE_LIST_LIMIT } from "@ivin/contracts/file"
import { indexMentions, mentionsFor } from "../../../../plugins/composer/src/rules/file-mentions.ts"

const FRAME_BUDGET_MS = 1000 / 60

test("typing 8 letters over a listing at FILE_LIST_LIMIT files narrows the list within a frame for each", () => {
  const files = Array.from(
    { length: FILE_LIST_LIMIT },
    (_, i) => `folder-${i % 500}/sub-${i % 7}/component-${i}.tsx`,
  )
  const index = indexMentions(files)
  const slowest = Array.from({ length: 8 }).reduce<number>((worst: number, _, at) => {
    const started = performance.now()
    mentionsFor(index, "componen".slice(0, at + 1))
    return Math.max(worst, performance.now() - started)
  }, 0)
  expect(slowest).toBeLessThan(FRAME_BUDGET_MS)
})
