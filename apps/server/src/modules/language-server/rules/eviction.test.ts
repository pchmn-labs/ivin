import { expect, test } from "vitest"
import { evictionCandidate } from "./eviction.ts"

test("a server with no view on screen goes before an older one with a view", () => {
  const picked = evictionCandidate([
    { id: "a", shown: true, lastUsedAt: 1 },
    { id: "b", shown: false, lastUsedAt: 5 },
    { id: "c", shown: false, lastUsedAt: 3 },
  ])
  expect(picked?.id).toBe("c")
})

test("when all have a view on screen, the least recently used goes", () => {
  const picked = evictionCandidate([
    { id: "a", shown: true, lastUsedAt: 4 },
    { id: "b", shown: true, lastUsedAt: 2 },
  ])
  expect(picked?.id).toBe("b")
})
