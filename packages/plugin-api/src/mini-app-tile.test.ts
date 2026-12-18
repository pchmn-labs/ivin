import { expect, test } from "vitest"
import { miniAppTile } from "./mini-app-tile.ts"

test("the same mini-app always gets the same hue, from the six of the palette", () => {
  const pods = { id: "/p/.ivin/apps/pods", name: " Pods" }
  expect(miniAppTile(pods)).toEqual(miniAppTile(pods))
  expect(miniAppTile(pods).letter).toBe("P")
  expect([0, 1, 2, 3, 4, 5]).toContain(miniAppTile({ id: "anything", name: "" }).hue)
})

test("a mini-app's accent is its tile's hue", () => {
  expect(miniAppTile({ id: "anything", name: "Pods", accent: "hue-4" }).hue).toBe(4)
})
