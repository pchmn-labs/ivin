import { expect, test } from "vitest"
import {
  firstTurnOutcome,
  newSessionRunOptions,
  runOptionChanges,
  sameRunOptions,
  unofferedChange,
} from "./run-options.ts"

const offer = (value: string) => ({ value, name: value.toUpperCase(), description: null })

const offered = {
  model: {
    values: ["a", "b"].map((value) => ({ ...offer(value), efforts: [], older: false })),
    default: "a",
  },
  effort: { values: [offer("low"), offer("high")], default: "low" },
  permissionMode: { values: [offer("ask"), offer("auto")], default: "ask" },
}

test("a new session takes the harness's defaults when its project has no last options", () => {
  expect(newSessionRunOptions(offered, null)).toEqual({
    model: "a",
    effort: "low",
    permissionMode: "ask",
  })
})

test("a new session takes each last value the harness still offers", () => {
  expect(
    newSessionRunOptions(offered, { model: "gone", effort: "high", permissionMode: "auto" }),
  ).toEqual({ model: "a", effort: "high", permissionMode: "auto" })
})

test("a change lists only the options whose value differs, in a fixed order, with their names", () => {
  expect(
    runOptionChanges(
      { model: "a", effort: "low", permissionMode: "ask" },
      { permissionMode: "auto", model: "a", effort: "high" },
      offered,
    ),
  ).toEqual([
    { option: "effort", from: "low", to: "high", fromName: "LOW", toName: "HIGH" },
    { option: "permissionMode", from: "ask", to: "auto", fromName: "ASK", toName: "AUTO" },
  ])
})

test("a value the harness no longer offers is named by its value", () => {
  expect(
    runOptionChanges(
      { model: "gone", effort: "low", permissionMode: "ask" },
      { model: "b" },
      offered,
    ),
  ).toEqual([{ option: "model", from: "gone", to: "b", fromName: "gone", toName: "B" }])
})

test("two sets of options are the same when every value matches", () => {
  const options = { model: "a", effort: "low", permissionMode: "ask" }
  expect(sameRunOptions(options, { ...options })).toBe(true)
  expect(sameRunOptions(options, { ...options, effort: "high" })).toBe(false)
})

const previous = { model: "a", effort: "low", permissionMode: "ask" }
const changed = { ...previous, effort: "high" }

test("a first turn without an error confirms the options it ran with", () => {
  expect(firstTurnOutcome(previous, changed, { message: "hi", error: null })).toEqual({
    type: "confirmed",
  })
})

test("a first turn that failed with changed options offers the previous ones back", () => {
  expect(firstTurnOutcome(previous, changed, { message: "hi", error: "boom" })).toEqual({
    type: "relaunchFailure",
    failure: { previous, message: "hi", error: "boom" },
  })
})

test("a first turn that failed offers nothing when no options were confirmed or none changed", () => {
  const failed = { message: "hi", error: "boom" }
  expect(firstTurnOutcome(null, changed, failed)).toEqual({ type: "none" })
  expect(firstTurnOutcome(previous, { ...previous }, failed)).toEqual({ type: "none" })
})

test("the first change to a value the harness does not offer is the one refused", () => {
  const current = { model: "a", effort: "low", permissionMode: "ask" }
  const unoffered = (requested: Partial<typeof current>) =>
    unofferedChange(runOptionChanges(current, requested, offered), offered)

  expect(unoffered({ model: "b", effort: "high" })).toBeUndefined()
  expect(unoffered({ model: "c", permissionMode: "yolo" })).toMatchObject({
    option: "model",
    to: "c",
  })
})

test("a value the harness no longer offers is not refused while it is left unchanged", () => {
  const current = { model: "retired", effort: "low", permissionMode: "ask" }
  const changes = runOptionChanges(current, { model: "retired", effort: "high" }, offered)
  expect(unofferedChange(changes, offered)).toBeUndefined()
})
