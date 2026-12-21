import { PassThrough } from "node:stream"
import { expect, test } from "vitest"
import { MAX_LINE_BYTES } from "../../../shared/bounded-lines.ts"
import { rpcConnection } from "./json-rpc.ts"

const tooLong = (head: string) => `${head}"${"x".repeat(MAX_LINE_BYTES)}"}\n`

test("an answer too long to read rejects its request instead of leaving it waiting", async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  const connection = rpcConnection(input, output, {})
  const answer = connection.request("session/prompt", {})
  output.write(tooLong(`{"jsonrpc":"2.0","id":0,"result":`))
  await expect(answer).rejects.toThrow("too long to read")
})

test("a request too long to read gets an error answer", async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  rpcConnection(input, output, {})
  const written = new Promise<string>((resolve) =>
    input.once("data", (data) => resolve(String(data))),
  )
  output.write(tooLong(`{"jsonrpc":"2.0","id":"a","method":"session/request_permission","params":`))
  expect(JSON.parse(await written)).toMatchObject({ id: "a", error: { code: -32600 } })
})

test("an answer whose id is past the cut rejects the pending requests", async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  const connection = rpcConnection(input, output, {})
  const answer = connection.request("session/prompt", {})
  output.write(tooLong(`{"jsonrpc":"2.0","result":{"method":"x","text":`))
  await expect(answer).rejects.toThrow("too long to read")
})
