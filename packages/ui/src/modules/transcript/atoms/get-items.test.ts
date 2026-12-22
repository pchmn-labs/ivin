import { afterEach, expect, test, vi } from "vitest"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { transcriptOf } from "./get-items.ts"

afterEach(() => vi.unstubAllGlobals())

const makeSetup = () =>
  makeTestRegistry(composeFakeServer(fakeSessionSlice(), fakeTranscriptSlice()))

const setup = async () => {
  const { registry, server } = makeSetup()
  // Mounting another server atom first avoids a crash when the feed is the first to build the runtime.
  registry.mount(sessionsOf("/p").ids)
  const transcript = transcriptOf("s1")
  registry.mount(transcript.view)
  await vi.waitFor(() => expect(registry.get(transcript.view).loaded).toBe(true))
  return { registry, server, transcript }
}

// Fed while its tab is open, as `tabTranscriptsAtom` does, with no view on screen.
const setupOffScreen = async () => {
  const { registry, server } = makeSetup()
  registry.mount(sessionsOf("/p").ids)
  const transcript = transcriptOf("s1")
  registry.mount(transcript.list.ids)
  await vi.waitFor(() => expect(registry.get(transcript.paging).loaded).toBe(true))
  return { registry, server, transcript }
}

const delta = (itemId: string, text: string, position = 0) =>
  ({
    type: "delta",
    sessionId: "s1",
    itemId,
    position,
    kind: "message",
    text,
  }) as const

test("deltas are applied in one write per frame, creating the item at its position", async () => {
  const { registry, server, transcript } = await setup()
  const writes = vi.fn()
  registry.subscribe(transcript.list.item("a"), writes)

  server.pushChange(delta("a", "Hel"))
  server.pushChange(delta("a", "lo"))
  server.pushChange(delta("a", "!"))
  await vi.waitFor(() =>
    expect(registry.get(transcript.list.item("a"))).toMatchObject({
      type: "message",
      role: "assistant",
      position: 0,
      text: "Hello!",
    }),
  )
  expect(writes).toHaveBeenCalledTimes(1)

  server.pushChange(delta("a", " More"))
  await vi.waitFor(() =>
    expect(registry.get(transcript.list.item("a"))).toMatchObject({ text: "Hello! More" }),
  )
})

test("only a shown transcript asks for an animation frame to apply its deltas", async () => {
  const requestFrame = vi.fn((run: () => void) => setTimeout(run, 0))
  vi.stubGlobal("requestAnimationFrame", requestFrame)
  const { registry, server, transcript } = await setupOffScreen()

  server.pushChange(delta("a", "hidden"))
  await vi.waitFor(() =>
    expect(registry.get(transcript.list.item("a"))).toMatchObject({ text: "hidden" }),
  )
  expect(requestFrame).not.toHaveBeenCalled()

  registry.mount(transcript.view)
  server.pushChange(delta("a", ", shown"))
  await vi.waitFor(() =>
    expect(registry.get(transcript.list.item("a"))).toMatchObject({ text: "hidden, shown" }),
  )
  expect(requestFrame).toHaveBeenCalledOnce()
})

test.each([
  ["shown", () => setup()],
  ["off screen", () => setupOffScreen()],
])("an upsert after deltas wins over the pending text of a transcript %s", async (_, start) => {
  const { registry, server, transcript } = await start()
  const stored: TranscriptItem = {
    id: "a",
    sessionId: "s1",
    position: 0,
    at: 0,
    type: "message",
    role: "assistant",
    text: "Final text",
    images: [],
    steer: false,
  }

  server.pushChange(delta("a", "stale"))
  server.pushChange({ type: "upsert", item: stored })
  // Deltas flush in the order they came, so once this one shows, the stale ones had their turn.
  server.pushChange(delta("b", "later", 1))
  await vi.waitFor(() =>
    expect(registry.get(transcript.list.item("b"))).toMatchObject({ text: "later" }),
  )
  expect(registry.get(transcript.list.item("a"))).toEqual(stored)
})

test("a feed that fails marks the transcript failed, and refreshing it loads the transcript", async () => {
  const { registry, server } = makeSetup()
  registry.mount(sessionsOf("/p").ids)
  server.failNextCall("transcript.watchItems")
  const transcript = transcriptOf("s1")
  registry.mount(transcript.view)
  await vi.waitFor(() =>
    expect(registry.get(transcript.view)).toMatchObject({ failed: true, loaded: false }),
  )

  registry.refresh(transcript.list.status)
  await vi.waitFor(() =>
    expect(registry.get(transcript.view)).toMatchObject({ failed: false, loaded: true }),
  )
})

test("a truncate removes the items from its position on, the streamed ones and their pending text included", async () => {
  const { registry, server, transcript } = await setup()
  const message = (id: string, position: number): TranscriptItem => ({
    id,
    sessionId: "s1",
    position,
    at: 0,
    type: "message",
    role: "user",
    text: id,
    images: [],
    steer: false,
  })
  server.pushChange({ type: "upsert", item: message("kept", 0) })
  server.pushChange({ type: "upsert", item: message("prompt", 1) })
  server.pushChange(delta("streamed", "Hel", 2))
  await vi.waitFor(() => expect(registry.get(transcript.list.ids)).toHaveLength(3))

  server.pushChange(delta("streamed", "lo", 2))
  server.pushChange({ type: "truncate", sessionId: "s1", position: 1 })
  server.pushChange(delta("after", "next", 3))
  await vi.waitFor(() => expect(registry.get(transcript.list.ids)).toContain("after"))
  expect(registry.get(transcript.list.ids)).toEqual(["kept", "after"])
})
