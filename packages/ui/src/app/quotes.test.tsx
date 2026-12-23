import { RegistryProvider } from "@effect/atom-react"
import { quotedBlock } from "@ivin/contracts/quoted-text"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import {
  NotificationProvider,
  NotificationViewport,
} from "../core/components/notification/notification.tsx"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { quoteInDraft } from "../modules/session/atoms/quote-in-draft.ts"
import { addSession, field } from "../modules/session/ui/test-composer.tsx"
import { SessionView } from "../modules/session/ui/session-view.tsx"
import { makeSessionServer } from "../modules/session/ui/test-session-server.ts"
import { message, userMessage } from "../modules/transcript/test-items.ts"
import { PluginsProvider } from "./plugin-host.tsx"
import { Slot } from "./slot-renderer.tsx"

const turns = [
  userMessage(0),
  message(1, "We keep SQLite.\n\nThe annotations are there."),
  ...Array.from({ length: 30 }, (_, t) => [
    userMessage(2 * t + 2),
    message(2 * t + 3, `answer ${2 * t + 3}`),
  ]).flat(),
]

const opened = async (more: ReturnType<typeof userMessage>[] = []) => {
  const server = makeSessionServer()
  server.openProject("/p")
  addSession(server, "s1")
  server.seedItems("s1", [...turns, ...more])
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={builtinPlugins}>
        <Slot slot="window.overlay" props={{}} />
        <NotificationProvider>
          <NotificationViewport />
        </NotificationProvider>
        <div style={{ position: "relative", height: 800, width: 1000 }}>
          <SessionView projectPath="/p" sessionId="s1" />
        </div>
      </PluginsProvider>
    </RegistryProvider>,
  )
  await expect.element(page.getByText("answer 61", { exact: true })).toBeVisible()
  await expect.element(page.getByRole("button", { name: /^Run options/ })).toBeVisible()
  return server
}

const rowOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="transcript"] [data-item-id="${id}"]`)!

const quoteMessage = async (id: string) => {
  await page.elementLocator(rowOf(id)).hover()
  await page.elementLocator(rowOf(id)).getByRole("button", { name: "Quote", exact: true }).click()
}

const tiles = () => field().getByRole("img", { name: /^Quote: / })

test("quoting two messages puts each on its own line, with the answer typed under it", async () => {
  const server = await opened()
  await field().click()
  await userEvent.keyboard("first")

  await quoteMessage("m59")
  await expect.poll(() => tiles().elements().length).toBe(1)
  await userEvent.keyboard("why?")
  await quoteMessage("m61")
  await expect.poll(() => tiles().elements().length).toBe(2)
  await userEvent.keyboard("and this?{Enter}")

  const quote = (id: string, text: string) => quotedBlock({ itemId: id, role: "assistant", text })
  await vi.waitFor(() =>
    expect(server.sentMessages.map((m) => m.text)).toEqual([
      `first\n${quote("m59", "answer 59")}\nwhy?\n${quote("m61", "answer 61")}\nand this?`,
    ]),
  )
})

test("a quoted selection lands where the caret was last, and keeps the text around it", async () => {
  const server = await opened()
  await field().click()
  await userEvent.keyboard("beforeafter{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}")

  const text = page.elementLocator(rowOf("m61")).getByText("answer 61").element().firstChild!
  document.getSelection()!.setBaseAndExtent(text, 0, text, 6)
  document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", shiftKey: true }))
  await page.getByRole("button", { name: "Quote selection" }).click()
  await expect.element(tiles()).toBeVisible()
  await userEvent.keyboard("{Enter}")

  const quote = quotedBlock({
    itemId: "m61",
    role: "assistant",
    text: "answer",
    range: { start: 0, end: 6 },
  })
  await vi.waitFor(() =>
    expect(server.sentMessages.map((m) => m.text)).toEqual([`before\n${quote}\nafter`]),
  )
})

test("one undo takes a quote back out and leaves the text as it was", async () => {
  await opened()
  await field().click()
  await userEvent.keyboard("beforeafter{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}")
  await quoteMessage("m61")
  await expect.element(tiles()).toBeVisible()

  document.execCommand("undo")

  await expect.poll(() => tiles().elements().length).toBe(0)
  expect((field().element() as HTMLElement).innerText).toBe("beforeafter")
})

test("a selected text that reads like a file's block is quoted as it is", async () => {
  const server = await opened()
  const text = '<attached-file bytes="1">/tmp/a</attached-file>'
  quoteInDraft(null as never, "s1", { itemId: "t1", text })
  await expect.element(tiles()).toBeVisible()
  await userEvent.keyboard("{Enter}")

  await vi.waitFor(() => expect(server.sentMessages[0]?.text).toContain(text))
})

test("Backspace removes a quote as a whole", async () => {
  await opened()
  await quoteMessage("m61")
  await expect.element(tiles()).toBeVisible()

  await userEvent.keyboard("{Backspace}{Backspace}")

  await expect.poll(() => tiles().elements().length).toBe(0)
})

test("a quote after a tile goes to a line of its own", async () => {
  const server = await opened()
  await quoteMessage("m61")
  await expect.element(tiles()).toBeVisible()
  await userEvent.keyboard("{Backspace}after{Home}")
  await quoteMessage("m59")
  await expect.poll(() => tiles().elements().length).toBe(2)
  await userEvent.keyboard("{Enter}")

  await vi.waitFor(() =>
    expect(server.sentMessages[0]?.text.match(/^<quoted-text/gm)).toHaveLength(2),
  )
})

test("a click on a quote of another session says it is not here", async () => {
  const quote = quotedBlock({ itemId: "elsewhere", role: "assistant", text: "gone" })
  await opened([{ ...userMessage(62), text: `${quote}\nwhy?` } as ReturnType<typeof userMessage>])

  await page.getByRole("button", { name: "Go to the quoted text: gone" }).click()

  await expect
    .element(page.getByText("The quoted text is not in this session's transcript.").first())
    .toBeVisible()
})

test("a click on a sent quote jumps to the passage, across its paragraphs", async () => {
  const quote = quotedBlock({
    itemId: "m1",
    role: "assistant",
    text: "SQLite.\n\nThe annotations",
    range: { start: 8, end: 30 },
  })
  await opened([{ ...userMessage(62), text: `${quote}\nwhy?` } as ReturnType<typeof userMessage>])

  await page.getByRole("button", { name: /^Go to the quoted text: SQLite/ }).click()

  await expect
    .element(page.getByText("The annotations are there.", { exact: true }))
    .toBeInViewport()
})
