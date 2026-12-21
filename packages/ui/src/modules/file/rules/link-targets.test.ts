import { expect, test } from "vitest"
import { linkTargetsOf } from "./file-link.ts"
import { extendBlockTargets, NO_BLOCK_TARGETS } from "./link-targets.ts"

const markdown =
  "See `src/a.ts` first.\n\n```ts\nconst b = `not/a/path.ts`\n```\n\nThen [src/c.ts](src/c.ts) and `src/d.ts`."

test("streamed a few characters at a time, the targets are those of the whole text", () => {
  let state = NO_BLOCK_TARGETS
  for (let end = 1; end <= markdown.length; end += 3)
    state = extendBlockTargets(state, markdown.slice(0, end))
  state = extendBlockTargets(state, markdown)
  expect(state.targets.flat()).toEqual(linkTargetsOf(markdown))
})

test("a finished block keeps its targets while the last one grows", () => {
  const start = extendBlockTargets(NO_BLOCK_TARGETS, "See `src/a.ts`.\n\nThen")
  const first = extendBlockTargets(start, "See `src/a.ts`.\n\nThen `src")
  const next = extendBlockTargets(first, "See `src/a.ts`.\n\nThen `src/b.ts`")
  expect(next.targets[0]).toBe(first.targets[0])
  expect(next.targets.flat()).toEqual(["src/a.ts", "src/b.ts"])
})
