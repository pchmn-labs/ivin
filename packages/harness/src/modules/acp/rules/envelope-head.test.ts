import { expect, test } from "vitest"
import { envelopeHead } from "./envelope-head.ts"

test("only top-level keys count, so a method inside a result does not make a request", () => {
  const head = envelopeHead(`{"jsonrpc":"2.0","result":{"method":"x","id":9,"text":"aaa`)
  expect([...head.keys]).toEqual(["jsonrpc", "result"])
  expect(head.id).toBeUndefined()
})

test("the id is read whether it is a number or a string, before or after the method", () => {
  expect(envelopeHead(`{"id":12,"method":"session/request_permission","params":{"a`).id).toBe(12)
  expect(envelopeHead(`{"method":"m","id":"a\\"b","params":{"a`).id).toBe('a"b')
})

test("an id cut short or with a bad escape is left out instead of throwing", () => {
  expect(envelopeHead(`{"jsonrpc":"2.0","id":12`).id).toBeUndefined()
  expect(envelopeHead(`{"id":"a\\q","result":{`).id).toBeUndefined()
})
