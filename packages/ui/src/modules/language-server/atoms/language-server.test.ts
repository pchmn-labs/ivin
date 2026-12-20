import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeLanguageServerSlice } from "../../../core/fake-server/language-server.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { connectionOf, showLanguageServerView } from "./language-server.ts"

const makeSetup = () => makeTestRegistry(composeFakeServer(fakeLanguageServerSlice()))
let { registry, server } = makeSetup()
let fake = server.languageServer
beforeEach(() => {
  ;({ registry, server } = makeSetup())
  fake = server.languageServer
})
afterEach(() => registry.dispose())

const relayOf = (serverId: string) => {
  const connection = registry.get(connectionOf(serverId))
  return connection.kind === "on" ? connection.relay : null
}

// A message the server streams before the call is subscribed is lost, so it is repeated until it shows.
const untilReceived = async (emit: () => void, received: () => boolean) =>
  vi.waitFor(
    () => {
      emit()
      expect(received()).toBe(true)
    },
    { timeout: 900 },
  )

test("what the server writes reaches the client, and what the client writes reaches the server", async () => {
  showLanguageServerView(registry, "s1", "view-a")
  await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())
  const received: Array<string> = []
  relayOf("s1")!.transport.subscribe((message) => void received.push(message))

  await untilReceived(
    () => fake.emit({ _tag: "message", data: '{"id":1}' }),
    () => received.includes('{"id":1}'),
  )
  relayOf("s1")!.transport.send('{"method":"initialize"}')

  await vi.waitFor(() => expect(fake.sent).toEqual(['{"method":"initialize"}']))
})

test("the views of one server share one connection", async () => {
  showLanguageServerView(registry, "s1", "view-a")
  showLanguageServerView(registry, "s1", "view-b")
  await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())
  const first = relayOf("s1")

  showLanguageServerView(registry, "s1", "view-c")

  expect(relayOf("s1")).toBe(first)
  expect(server.callsOf("languageServer.messages")).toBe(1)
})

test("the server is told when a view is on screen and when it is not", async () => {
  const hide = showLanguageServerView(registry, "s1", "view-a")
  await vi.waitFor(() => expect(fake.shows).toEqual([{ viewId: "view-a", shown: true }]))

  hide()

  await vi.waitFor(() => expect(fake.shows.at(-1)).toEqual({ viewId: "view-a", shown: false }))
})

test("a server that exits while a view is on screen is connected to again", async () => {
  showLanguageServerView(registry, "s1", "view-a")
  await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())
  const first = relayOf("s1")

  await vi.waitFor(
    () => {
      fake.emit({ _tag: "exited", reason: "crashed" })
      expect(server.callsOf("languageServer.messages")).toBe(2)
      expect(relayOf("s1")).not.toBeNull()
      expect(relayOf("s1")).not.toBe(first)
    },
    { timeout: 900 },
  )
})

test("a server that exits with no view on screen drops its state, and connects again when a view shows", async () => {
  const hide = showLanguageServerView(registry, "s1", "view-a")
  await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())
  hide()
  const connection = connectionOf("s1")

  await vi.waitFor(
    () => {
      fake.emit({ _tag: "exited", reason: "idle" })
      expect(registry.getNodes().has(connection)).toBe(false)
    },
    { timeout: 900 },
  )
  expect(server.callsOf("languageServer.messages")).toBe(1)

  showLanguageServerView(registry, "s1", "view-b")
  await vi.waitFor(() => expect(server.callsOf("languageServer.messages")).toBe(2))
})

test("a server that gave up is not connected to again until a file view opens", async () => {
  showLanguageServerView(registry, "s1", "view-a")
  await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())

  await vi.waitFor(
    () => {
      fake.emit({ _tag: "gave-up" })
      expect(registry.get(connectionOf("s1")).kind).toBe("gave-up")
    },
    { timeout: 900 },
  )
  expect(server.callsOf("languageServer.messages")).toBe(1)

  showLanguageServerView(registry, "s1", "view-b")
  await vi.waitFor(() => expect(server.callsOf("languageServer.messages")).toBe(2))
})

test("a client the server did not initialize connects again when a file view opens", async () => {
  showLanguageServerView(registry, "s1", "view-a")
  await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())
  const first = relayOf("s1")!

  first.onInitializeFailed?.()

  expect(registry.get(connectionOf("s1")).kind).toBe("not-initialized")
  showLanguageServerView(registry, "s1", "view-b")
  await vi.waitFor(() => {
    expect(server.callsOf("languageServer.messages")).toBe(2)
    expect(relayOf("s1")).not.toBeNull()
  })
  expect(relayOf("s1")).not.toBe(first)
})

test.each(["evicted", "idle"] as const)(
  "a server stopped as %s while a view is on screen is not connected to again by itself",
  async (reason) => {
    showLanguageServerView(registry, "s1", "view-a")
    await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())

    await vi.waitFor(
      () => {
        fake.emit({ _tag: "exited", reason })
        expect(registry.get(connectionOf("s1")).kind).toBe("ended")
      },
      { timeout: 900 },
    )
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(server.callsOf("languageServer.messages")).toBe(1)

    showLanguageServerView(registry, "s1", "view-b")
    await vi.waitFor(() => expect(server.callsOf("languageServer.messages")).toBe(2))
  },
)

test("a server the process no longer knows ends the connection as not found", async () => {
  fake.unknown = true
  showLanguageServerView(registry, "s1", "view-a")

  await vi.waitFor(() =>
    expect(registry.get(connectionOf("s1"))).toEqual({ kind: "ended", reason: "not-found" }),
  )
})

test("a server that gave up while on screen drops its state when its last view hides", async () => {
  const hide = showLanguageServerView(registry, "s1", "view-a")
  await vi.waitFor(() => expect(relayOf("s1")).not.toBeNull())
  await vi.waitFor(
    () => {
      fake.emit({ _tag: "gave-up" })
      expect(registry.get(connectionOf("s1")).kind).toBe("gave-up")
    },
    { timeout: 900 },
  )
  const connection = connectionOf("s1")

  hide()

  await vi.waitFor(() => expect(registry.getNodes().has(connection)).toBe(false))
})
