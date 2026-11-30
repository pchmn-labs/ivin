import { expect, test } from "vitest"
import { makeRelay } from "./relay.ts"

test("a message of the server reaches every subscriber, until it unsubscribes", () => {
  const relay = makeRelay(() => {})
  const first: Array<string> = []
  const second: Array<string> = []
  const onFirst = (message: string) => void first.push(message)
  relay.transport.subscribe(onFirst)
  relay.transport.subscribe((message) => void second.push(message))

  relay.deliver('{"id":1}')
  relay.transport.unsubscribe(onFirst)
  relay.deliver('{"id":2}')

  expect(first).toEqual(['{"id":1}'])
  expect(second).toEqual(['{"id":1}', '{"id":2}'])
})

test("what the client sends is written as it is", () => {
  const sent: Array<string> = []
  const relay = makeRelay((message) => void sent.push(message))
  relay.transport.send('{"method":"initialized"}')
  expect(sent).toEqual(['{"method":"initialized"}'])
})

test("a request to refresh the diagnostics is answered and not given to the client", () => {
  const sent: Array<string> = []
  const relay = makeRelay((message) => void sent.push(message))
  const received: Array<string> = []
  relay.transport.subscribe((message) => void received.push(message))
  let stale = 0
  relay.onDiagnosticsStale = () => void stale++

  relay.deliver('{"jsonrpc":"2.0","id":"ts7","method":"workspace/diagnostic/refresh"}')

  expect(JSON.parse(sent[0]!)).toEqual({ jsonrpc: "2.0", id: "ts7", result: null })
  expect(received).toEqual([])
  expect(stale).toBe(1)
})

test("a message that only mentions the refresh method goes to the client", () => {
  const relay = makeRelay(() => {})
  const received: Array<string> = []
  relay.transport.subscribe((message) => void received.push(message))
  const log = '{"method":"window/logMessage","params":{"message":"workspace/diagnostic/refresh"}}'
  relay.deliver(log)
  expect(received).toEqual([log])
})

test("closing tells the client side once the server's stream ended", () => {
  const relay = makeRelay(() => {})
  let closed = 0
  relay.onClose = () => void closed++
  relay.close()
  expect(closed).toBe(1)
})
