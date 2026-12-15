import { RegistryProvider, useAtomMount } from "@effect/atom-react"
import type { AnnotationTarget, Json, ServerContext } from "@ivin/plugin-api/server"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activate as activatePinsServer } from "../../../../plugins/pins/src/server.ts"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { ServerClient, serverClientLayerAtom } from "../core/server-client.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { transcriptOf } from "../modules/transcript/atoms/get-items.ts"
import { message, userMessage } from "../modules/transcript/test-items.ts"
import { SessionActions } from "../modules/transcript/ui/session-actions.tsx"
import { TranscriptView } from "../modules/transcript/ui/transcript-view.tsx"
import { PluginsProvider } from "./plugin-host.tsx"
import { Slot } from "./slot-renderer.tsx"

// Turn t is question 2t and answer 2t + 1.
const turns = Array.from({ length: 40 }, (_, t) => [
  userMessage(2 * t),
  message(2 * t + 1, `answer ${2 * t + 1}: run pnpm export now`),
]).flat()

function KeptTranscript() {
  useAtomMount(transcriptOf("s1").list.ids)
  return null
}

// The pins plugin's server half, its annotations kept by the fake server.
const serveThePinsCommands = (server: ReturnType<typeof makeFakeServer>) => {
  const rpc = <A,>(call: (client: ServerClient["Service"]) => Effect.Effect<A, unknown>) =>
    Effect.runPromise(
      Effect.gen(function* () {
        return yield* call(yield* ServerClient)
      }).pipe(Effect.provide(server.layer)),
    )
  const ctx = {
    annotations: {
      add: (target: AnnotationTarget, { kind, data }: { kind: string; data: Json }) =>
        rpc((client) => client["annotation.add"]({ target, ns: "pins", kind, data })),
      remove: (id: string) => rpc((client) => client["annotation.remove"]({ id })),
      list: (target: AnnotationTarget, kind?: string) =>
        rpc((client) => client["annotation.list"]({ target, kind: kind ?? null })),
    },
    commands: {
      register: (id: string, handler: (args: Json) => Promise<Json | void>) =>
        void server.pluginCommands.set(id, async (args) => handler(args)),
    },
  } as unknown as ServerContext
  void activatePinsServer(ctx)
}

const opened = async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns)
  serveThePinsCommands(server)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <KeptTranscript />
      <PluginsProvider plugins={builtinPlugins}>
        <Slot slot="window.overlay" props={{}} />
        <SessionActions sessionId="s1" placement="header" />
        <div style={{ position: "relative", height: 800, width: 1000 }}>
          <TranscriptView sessionId="s1" />
        </div>
      </PluginsProvider>
    </RegistryProvider>,
  )
  await expect.element(page.getByText("answer 79", { exact: false })).toBeVisible()
  return server
}

const rowOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="transcript"] [data-item-id="${id}"]`)
const row = (id: string) => page.elementLocator(rowOf(id)!)
const gutterOf = (id: string) => rowOf(id)?.querySelector<HTMLElement>(".iv-message-gutter button")
const markedMarks = () => document.querySelectorAll('[data-testid="message-marks"] [data-marked]')
const boxes = (id: string) =>
  document.querySelectorAll(`[data-item-id="${id}"] .iv-message-highlights__box`)

const pinSelection = async (id: string, part: string) => {
  const text = [...row(id).element().querySelectorAll("p")].find((p) =>
    p.textContent?.includes(part),
  )!
  const node = text.firstChild as Text
  const from = node.data.indexOf(part)
  document.getSelection()!.setBaseAndExtent(node, from, node, from + part.length)
  document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", shiftKey: true }))
  await page.getByRole("button", { name: "Pin selection" }).click()
}

test("pinning a whole answer from its row shows Unpin, its gutter pin and its turn's mark, and the gutter pin unpins it", async () => {
  await opened()
  await row("m79").hover()
  await row("m79").getByRole("button", { name: "Pin", exact: true }).click()

  await expect.element(row("m79").getByRole("button", { name: "Unpin" }).first()).toBeVisible()
  await expect.poll(() => markedMarks().length).toBe(1)
  await expect.poll(() => gutterOf("m79")?.ariaLabel).toBe("Unpin")

  gutterOf("m79")!.click()

  await expect.poll(() => markedMarks().length).toBe(0)
  await expect.poll(() => gutterOf("m79")).toBeNull()
})

test("a pinned part of an answer is drawn as boxes, and its Unpin removes it", async () => {
  await opened()
  await pinSelection("m77", "pnpm export")

  await expect.poll(() => boxes("m77").length).toBe(1)
  await expect.poll(() => markedMarks().length).toBe(1)

  const box = boxes("m77")[0]!.getBoundingClientRect()
  await userEvent.hover(row("m77"), {
    position: {
      x: box.left + 4 - row("m77").element().getBoundingClientRect().left,
      y: box.top + 4 - row("m77").element().getBoundingClientRect().top,
    },
  })
  await expect
    .poll(() => rowOf("m77")!.querySelector(".iv-message-highlights__action"))
    .not.toBeNull()
  await page
    .elementLocator(rowOf("m77")!.querySelector(".iv-message-highlights__action")!)
    .getByRole("button", { name: "Unpin" })
    .click()

  await expect.poll(() => boxes("m77").length).toBe(0)
})

test("the Unpin of a pinned part stays while the pointer crosses the gap up to it", async () => {
  await opened()
  await pinSelection("m77", "pnpm export")
  await expect.poll(() => boxes("m77").length).toBe(1)

  const box = boxes("m77")[0]!.getBoundingClientRect()
  const origin = row("m77").element().getBoundingClientRect()
  const action = () => rowOf("m77")!.querySelector(".iv-message-highlights__action")
  await userEvent.hover(row("m77"), {
    position: { x: box.right - 4 - origin.left, y: box.top + 4 - origin.top },
  })
  await expect.poll(action).not.toBeNull()
  await userEvent.hover(row("m77"), {
    position: { x: box.right - 4 - origin.left, y: box.top - 2 - origin.top },
  })

  await expect.poll(action).not.toBeNull()
  await page.elementLocator(action()!).getByRole("button", { name: "Unpin" }).click()
  await expect.poll(() => boxes("m77").length).toBe(0)
})

test("a click on a pin in the Pins card brings an answer whose page is not loaded on screen", async () => {
  const server = await opened()
  await server.pluginCommands.get("pins.add")!({
    sessionId: "s1",
    pins: [{ itemId: "m3", position: 3, role: "assistant", at: 0, excerpt: "answer 3" }],
  })
  expect(rowOf("m3")).toBeNull()

  await page.getByRole("button", { name: "Pins · 1" }).click()
  await page.getByTestId("pin-row").getByRole("button").first().click()

  await expect.poll(() => rowOf("m3")).not.toBeNull()
  await expect.element(row("m3")).toBeInViewport()
  await expect.poll(() => gutterOf("m3")).not.toBeNull()
})
