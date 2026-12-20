import { expect, test } from "vitest"
import { completeTextArgs, printResultOf } from "./print-output.ts"

test("completeTextArgs passes the prompt attached to --print and disables slash commands", () => {
  expect(completeTextArgs("-leading dash")).toEqual([
    "--output-format",
    "json",
    "--model",
    "gemini-4-hydrogen",
    "--effort",
    "low",
    "--disable-slash-commands",
    "--print=-leading dash",
  ])
})

test("printResultOf extracts the trimmed response from a successful JSON reply", () => {
  expect(printResultOf(JSON.stringify({ status: "SUCCESS", response: "  hello world\n" }))).toEqual(
    { ok: true, text: "hello world" },
  )
})

test("printResultOf reports non-success, empty and unreadable outputs", () => {
  expect(printResultOf("")).toEqual({ ok: false, message: "Antigravity returned no reply" })
  expect(printResultOf("not json")).toEqual({
    ok: false,
    message: "Antigravity returned an unreadable reply",
  })
  expect(printResultOf(JSON.stringify({ status: "ERROR", error: "not signed in" }))).toEqual({
    ok: false,
    message: "not signed in",
  })
  expect(printResultOf(JSON.stringify({ status: "SUCCESS", response: "   " }))).toEqual({
    ok: false,
    message: "Antigravity returned an empty reply",
  })
})
