import { expect, test } from "vitest"
import {
  BODY_COUNT,
  EYES_COUNT,
  HUE_COUNT,
  TOP_COUNT,
  creature,
  drawCreature,
  nameSeed,
  shownCreature,
} from "./creature.ts"

test("the same name always gives the same creature", () => {
  expect(creature("ivin")).toEqual(creature("ivin"))
})

test("different names give different creatures", () => {
  const sprites = new Set(
    ["ivin", "silbo", "api", "website", "docs"].map((n) => JSON.stringify(creature(n))),
  )
  expect(sprites.size).toBeGreaterThan(1)
})

test("every part is one of the drawn ones", () => {
  for (const name of ["a", "ivin", "silbo", "my-project", "日本語"]) {
    const { body, top, eyes } = creature(name)
    expect(body).toBeGreaterThanOrEqual(0)
    expect(body).toBeLessThan(BODY_COUNT)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(top).toBeLessThan(TOP_COUNT)
    expect(eyes).toBeGreaterThanOrEqual(0)
    expect(eyes).toBeLessThan(EYES_COUNT)
  }
})

test("the hue is one of the project hues", () => {
  for (const name of ["a", "ivin", "silbo", "my-project", "日本語"]) {
    const { hue } = creature(name)
    expect(Number.isInteger(hue)).toBe(true)
    expect(hue).toBeGreaterThanOrEqual(0)
    expect(hue).toBeLessThan(HUE_COUNT)
  }
})

test("a project with no chosen icon keeps the creature its name gives", () => {
  expect(shownCreature("ivin")).toEqual(creature("ivin"))
  expect(shownCreature("ivin", {})).toEqual(creature("ivin"))
  expect(creature("ivin")).toEqual(drawCreature(nameSeed("ivin")))
})

test("a chosen seed draws the same creature each time, and a chosen hue replaces its hue", () => {
  const drawn = shownCreature("ivin", { seed: -123456, hue: 4 })

  expect({ ...drawn, hue: 0 }).toEqual({ ...drawCreature(-123456), hue: 0 })
  expect(drawn.hue).toBe(4)
  expect(shownCreature("other", { seed: -123456 })).toEqual(drawCreature(-123456))
})

test("a chosen hue alone keeps the name's creature", () => {
  expect({ ...shownCreature("ivin", { hue: 2 }), hue: 0 }).toEqual({ ...creature("ivin"), hue: 0 })
})
