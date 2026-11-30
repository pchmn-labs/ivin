import { expect, test } from "vitest"
import { fileUri } from "./file-uri.ts"

test("a path becomes a file URI with its special characters escaped", () => {
  expect(fileUri("/work/my app/é#.ts")).toBe("file:///work/my%20app/%C3%A9%23.ts")
})
