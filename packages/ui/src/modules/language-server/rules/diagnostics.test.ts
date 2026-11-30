import { expect, test } from "vitest"
import { type LspDiagnostic, toViewDiagnostic } from "./diagnostics.ts"

const at = (line: number, character: number) => ({ line, character })
const offsetOf = ({ line, character }: { line: number; character: number }) =>
  line * 100 + character
const item = (change: Partial<LspDiagnostic>): LspDiagnostic => ({
  range: { start: at(1, 2), end: at(1, 6) },
  message: "m",
  ...change,
})

test("an error and a warning keep their severity and their range", () => {
  expect(toViewDiagnostic(item({ severity: 1 }), offsetOf)).toMatchObject({
    from: 102,
    to: 106,
    severity: "error",
    message: "m",
  })
  expect(toViewDiagnostic(item({ severity: 2 }), offsetOf).severity).toBe("warning")
})

test("a diagnostic without a severity is an error", () => {
  expect(toViewDiagnostic(item({}), offsetOf).severity).toBe("error")
})

test("code tagged as unnecessary is faded, even when reported as a warning", () => {
  expect(toViewDiagnostic(item({ severity: 2, tags: [1] }), offsetOf)).toMatchObject({
    severity: "hint",
    markClass: "iv-lsp-unused",
  })
  expect(toViewDiagnostic(item({ severity: 2, tags: [2] }), offsetOf).markClass).toBeUndefined()
})

test("the source shows the server's error code in parentheses", () => {
  expect(toViewDiagnostic(item({ source: "ts", code: 2304 }), offsetOf).source).toBe("ts(2304)")
  expect(toViewDiagnostic(item({ source: "ts" }), offsetOf).source).toBe("ts")
})
