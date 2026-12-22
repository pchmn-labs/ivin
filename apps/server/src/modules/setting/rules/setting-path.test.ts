import { defaultSettings } from "@ivin/contracts/setting"
import { expect, test } from "vitest"
import { checkSetting, valueAt } from "./setting-path.ts"

test("a value of the setting's type is accepted, whatever path holds it", () => {
  expect(checkSetting("tabs.stopAgentOnClose", false)).toEqual({ ok: true })
  expect(checkSetting("worktrees.removeOnTabClose", true)).toEqual({ ok: true })
})

test("an unknown path, or one that names a section, is refused with the known paths", () => {
  for (const path of ["tabs.nope", "tabs", "", "tabs.stopAgentOnClose.x", "constructor"]) {
    expect(checkSetting(path, true)).toEqual({ ok: false, reason: "unknownPath" })
  }
})

test("a value of the wrong type is refused with the type the setting takes", () => {
  for (const value of ["maybe", "false", 0, null, { a: 1 }, [true]]) {
    expect(checkSetting("tabs.stopAgentOnClose", value)).toEqual({
      ok: false,
      reason: "invalidValue",
      expected: "boolean",
    })
  }
})

test("a setting with fixed values takes one of them and is refused with the list", () => {
  expect(checkSetting("sidebar.layout", "strip")).toEqual({ ok: true })
  for (const value of ["column", "Strip", true, null]) {
    expect(checkSetting("sidebar.layout", value)).toEqual({
      ok: false,
      reason: "invalidValue",
      expected: "oneOf",
      allowed: ["rail", "strip"],
    })
  }
})

test("a count of minutes takes a whole number of 0 or more", () => {
  for (const value of [0, 10, 120]) {
    expect(checkSetting("agents.stopWhenIdleMinutes", value)).toEqual({ ok: true })
  }
  for (const value of [-1, 1.5, "10", true, null]) {
    expect(checkSetting("agents.stopWhenIdleMinutes", value)).toEqual({
      ok: false,
      reason: "invalidValue",
      expected: "wholeNumber",
    })
  }
})

test("a value is read at a leaf or a section, and the whole settings at no path", () => {
  const settings = {
    ...defaultSettings,
    tabs: { ...defaultSettings.tabs, stopAgentOnClose: false },
  }
  expect(valueAt(settings, null)).toEqual(settings)
  expect(valueAt(settings, "tabs")).toEqual(settings.tabs)
  expect(valueAt(settings, "tabs.stopAgentOnClose")).toBe(false)
  expect(valueAt(settings, "tabs.nope")).toBeUndefined()
  expect(valueAt(settings, "tabs.stopAgentOnClose.x")).toBeUndefined()
  expect(valueAt(settings, "toString")).toBeUndefined()
})

test("an agent's variables take names and strings, and a refused one is named with its reason", () => {
  expect(checkSetting("claude.env", { CLAUDE_CONFIG_DIR: "/work", EMPTY: "" })).toEqual({
    ok: true,
  })
  for (const value of ["A=1", ["A"], null]) {
    expect(checkSetting("claude.env", value)).toEqual({
      ok: false,
      reason: "invalidValue",
      expected: "variables",
    })
  }
  for (const [name, value] of [
    ["PATH", "/bin"],
    ["IVIN_SESSION_ID", "s1"],
    ["", "1"],
    ["A=B", "1"],
    ["A B", "1"],
    ["A", 1],
    ["A", "a\0b"],
  ] as const) {
    expect(checkSetting("agy.env", { FINE: "1", [name]: value })).toMatchObject({
      ok: false,
      expected: "variables",
      variable: { name },
    })
  }
})
