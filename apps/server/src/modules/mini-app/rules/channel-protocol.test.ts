import { expect, test } from "vitest"
import { ErrorCode, checkChannelCall, readChannelLine } from "./channel-protocol.ts"

test("a channel line reads as a request, a notification, a result or an error", () => {
  expect(
    readChannelLine('{"jsonrpc":"2.0","id":1,"method":"notify","params":{"message":"hi"}}'),
  ).toEqual({ kind: "request", id: 1, method: "notify", params: { message: "hi" } })
  expect(readChannelLine('{"jsonrpc":"2.0","method":"ping"}')).toEqual({
    kind: "notification",
    method: "ping",
    params: undefined,
  })
  expect(readChannelLine('{"jsonrpc":"2.0","id":"a","result":null}')).toEqual({
    kind: "result",
    id: "a",
    result: null,
  })
  expect(readChannelLine('{"jsonrpc":"2.0","id":2,"error":{"code":-1,"message":"no"}}')).toEqual({
    kind: "error",
    id: 2,
    code: -1,
    message: "no",
  })
})

test("a line that is not JSON-RPC 2.0 is invalid, with its id when it has one", () => {
  expect(readChannelLine("not json")).toEqual({ kind: "invalid", id: null, code: ErrorCode.parse })
  expect(readChannelLine('{"id":3,"method":"notify"}')).toEqual({
    kind: "invalid",
    id: 3,
    code: ErrorCode.invalidRequest,
  })
  expect(readChannelLine('{"jsonrpc":"2.0","id":4,"method":"notify","params":[1]}')).toEqual({
    kind: "invalid",
    id: 4,
    code: ErrorCode.invalidParams,
  })
})

test("a call is allowed only when app.json declares its permission", () => {
  expect(checkChannelCall("notify", ["notify"])).toEqual({ kind: "allowed", method: "notify" })
  expect(checkChannelCall("sessions.list", ["notify"])).toMatchObject({
    kind: "refused",
    code: ErrorCode.notPermitted,
  })
  expect(checkChannelCall("shell.run", ["notify"])).toMatchObject({
    kind: "refused",
    code: ErrorCode.methodNotFound,
  })
})
