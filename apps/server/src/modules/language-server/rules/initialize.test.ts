import { expect, test } from "vitest"
import { isInitializeRequest } from "./initialize.ts"

test("only a message whose method is initialize is an initialize request", () => {
  expect(isInitializeRequest('{"jsonrpc":"2.0","id":1,"method":"initialize"}')).toBe(true)
  expect(isInitializeRequest('{"jsonrpc":"2.0","method":"initialized"}')).toBe(false)
  expect(isInitializeRequest('{"method":"x","params":{"text":"initialize"}}')).toBe(false)
  expect(isInitializeRequest('{"method":"initialize"')).toBe(false)
})
