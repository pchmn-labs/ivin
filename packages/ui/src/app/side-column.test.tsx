import { defineUi, type UiContext, type ViewProps } from "@ivin/plugin-api/ui"
import { useState } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { untilOpenSessions } from "../core/test-app-state.tsx"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { mountApp } from "./test-app.tsx"
import { fakeDesktop, openLinksIn } from "./web-links-test-helpers.tsx"
import { card, item, makeServer, showFiles } from "./open-files-test-helpers.tsx"

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
const toggleKeys = `{${mod}>}{Alt>}b{/Alt}{/${mod}}`

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1500, 900)
})
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

function Note({ params, placement }: ViewProps) {
  const [draft, setDraft] = useState("")
  if (params["broken"] === true) throw new Error("view broke")
  return (
    <label>
      note {JSON.stringify(params["id"])} in {placement}
      <input value={draft} onChange={(event) => setDraft(event.target.value)} />
    </label>
  )
}

const setup = async () => {
  let context: UiContext | null = null
  const demo: UiPluginEntry = {
    manifest: {
      id: "demo",
      views: [
        {
          name: "note",
          title: "Note",
          icon: "file",
          placements: ["side", "subView", "sheet"],
          defaultPlacement: "side",
          restore: true,
        },
      ],
    },
    activate: defineUi((ctx) => {
      context = ctx
      ctx.views.register("note", {
        component: Note,
        title: ({ id }) => `Note ${JSON.stringify(id)}`,
        useLive: ({ params }) => ({
          closing: {
            confirmation:
              params["id"] === 9 ? { title: "Discard note 9?", confirmLabel: "Discard" } : null,
          },
        }),
      })
    }),
  }
  const server = makeServer()
  await mountApp(server, { height: 800, plugins: [...builtinPlugins, demo] })
  await vi.waitFor(() => expect(context).not.toBeNull())
  await untilOpenSessions(2)
  const open = (id: number, more: { broken?: true } = {}) =>
    context!.views.open("s1", "demo/note", { id, ...more })
  return { server, open, openView: context!.views.open }
}

const column = () => page.getByRole("region", { name: "Side column" })
const heading = (name: string) => column().getByRole("button", { name, exact: true })
const body = (id: number, placement = "side") => page.getByText(`note ${id} in ${placement}`)
const menuOf = (name: string) => column().getByRole("button", { name: `Actions of ${name}` })
const focus = (locator: { element: () => Element }) => (locator.element() as HTMLElement).focus()

test("a side view stays visible while files open, select and close, and in full width", async () => {
  const { open } = await setup()
  expect(await open(1)).toBeUndefined()
  await expect.element(body(1)).toBeVisible()

  await showFiles()
  await item("README.md").click()
  await item("src").click()
  await item("main.ts").click()
  await card().getByRole("tab", { name: "README.md" }).click()
  await expect.element(body(1)).toBeVisible()

  await card().getByRole("button", { name: "Full width" }).click()
  await expect.element(card().getByRole("button", { name: "Beside chat" })).toBeVisible()
  await expect.element(body(1)).toBeVisible()
  await card().getByRole("tab", { name: "Session" }).click()
  await expect.element(page.getByRole("textbox", { name: "Message" })).toBeVisible()
  await body(1).click()
  const chat = document.querySelector(".iv-tab-view__session")!.getBoundingClientRect()
  expect(chat.right).toBeLessThanOrEqual(column().element().getBoundingClientRect().left)
})

test("two side views show together and fold on their own, a folded one keeping what was typed in it", async () => {
  const { open } = await setup()
  await open(1)
  await open(2)
  await expect.element(body(1)).toBeVisible()
  await expect.element(body(2)).toBeVisible()
  await column().getByRole("textbox").first().fill("half a thought")

  await expect.element(heading("Note 1")).toBeVisible()
  focus(heading("Note 1"))
  await userEvent.keyboard("{Enter}")
  await expect.element(body(1)).not.toBeVisible()
  await expect.element(body(2)).toBeVisible()

  await userEvent.keyboard("{Enter}")
  await expect.element(column().getByRole("textbox").first()).toHaveValue("half a thought")
})

test("opening an equal view unfolds it and shows the column the user hid", async () => {
  const { server, open } = await setup()
  await open(1)
  await heading("Note 1").click()
  await expect.element(body(1)).not.toBeVisible()
  await userEvent.keyboard(toggleKeys)
  await expect.element(column()).not.toBeInTheDocument()

  await open(1)

  await expect.element(body(1)).toBeVisible()
  expect(server.sideColumns.get("s1")).toMatchObject({ views: [{ folded: false }], hidden: false })
})

test("Move to takes a view out of the column and back without its close confirmation, the focus on its heading", async () => {
  const { open } = await setup()
  await open(9)

  await menuOf("Note 9").click()
  await page.getByRole("menuitem", { name: "Beside chat" }).click()
  await expect.element(body(9, "subView")).toBeVisible()
  await expect.poll(() => column().query()).toBeNull()

  await card().getByRole("tab", { name: "Note 9" }).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Side column" }).click()
  await expect.element(body(9)).toBeVisible()
  await expect.element(heading("Note 9")).toHaveFocus()
  await expect.poll(() => card().query()).toBeNull()

  await menuOf("Note 9").click()
  await page.getByRole("menuitem", { name: "Sheet" }).click()
  await expect.element(body(9, "sheet")).toBeVisible()
  expect(page.getByText("Discard note 9?").query()).toBeNull()
})

test("a move between the column and beside the chat that fails leaves the view where it was", async () => {
  const { server, open } = await setup()
  await open(1)
  server.failNextCall("tab.openSubView")

  await menuOf("Note 1").click()
  await page.getByRole("menuitem", { name: "Beside chat" }).click()

  await expect.element(page.getByText("Could not move the view.").first()).toBeVisible()
  await expect.element(body(1)).toBeVisible()
  expect(card().query()).toBeNull()
})

test("with the keyboard, Close asks the view's confirmation, then moves the focus to the next heading, and to the composer after the last", async () => {
  const { open } = await setup()
  await open(1)
  await open(9)
  await expect.element(menuOf("Note 9")).toBeVisible()
  const closeWithKeys = async (name: string) => {
    focus(menuOf(name))
    await userEvent.keyboard("{Enter}")
    await expect.element(page.getByRole("menuitem", { name: "Close" })).toBeVisible()
    focus(page.getByRole("menuitem", { name: "Close" }))
    await userEvent.keyboard("{Enter}")
  }

  await closeWithKeys("Note 9")
  await page.getByRole("button", { name: "Discard" }).click()
  await expect.element(heading("Note 9")).not.toBeInTheDocument()
  await expect.element(heading("Note 1")).toHaveFocus()

  await closeWithKeys("Note 1")
  await expect.element(column()).not.toBeInTheDocument()
  await expect.element(page.getByRole("textbox", { name: "Message" })).toHaveFocus()
})

test("hiding the column with its key from inside it moves the focus to the composer, and the key shows it again", async () => {
  const { open } = await setup()
  await open(1)
  await expect.element(heading("Note 1")).toBeVisible()
  focus(heading("Note 1"))

  await userEvent.keyboard(toggleKeys)
  await expect.element(column()).not.toBeInTheDocument()
  await expect.element(page.getByRole("textbox", { name: "Message" })).toHaveFocus()

  await userEvent.keyboard(toggleKeys)
  await expect.element(body(1)).toBeVisible()
})

test("the arrow keys resize the column, never past the chat's minimum width", async () => {
  const { open } = await setup()
  await open(1)
  const handle = column().getByRole("separator", { name: "Resize the side column" })
  await expect.element(handle).toBeInTheDocument()
  const width = () => column().element().getBoundingClientRect().width
  const before = width()
  focus(handle)
  await userEvent.keyboard("{ArrowLeft}")
  await expect.poll(width).toBe(before + 16)
  for (let i = 0; i < 60; i++) await userEvent.keyboard("{ArrowLeft}")
  const chat = document.querySelector(".iv-tab-view__session")!
  expect(chat.getBoundingClientRect().width).toBeGreaterThanOrEqual(320)
})

test("the column gives way when the window is too narrow, says so when asked for, and comes back with the room", async () => {
  const { open } = await setup()
  await open(1)
  await showFiles()
  await item("README.md").click()
  await expect.element(body(1)).toBeVisible()

  await page.viewport(1000, 900)
  await expect.element(body(1)).not.toBeVisible()
  await expect.element(card()).toBeVisible()
  await userEvent.keyboard(toggleKeys)
  await expect.element(page.getByText(/once the window is wide enough/).first()).toBeVisible()

  await page.viewport(1500, 900)
  await expect.element(body(1)).toBeVisible()
})

test("a side view that throws shows its error in its own place", async () => {
  const { open } = await setup()
  await open(1, { broken: true })
  await open(2)
  await expect
    .element(column().getByRole("region", { name: "Note 1" }).getByRole("alert"))
    .toHaveTextContent("plugin demo failed — see ivin plugin logs demo")
  await expect.element(body(2)).toBeVisible()
  await expect.element(page.getByRole("textbox", { name: "Message" })).toBeVisible()
})

test("Hide side column in a view's menu moves the focus to the composer", async () => {
  const { open } = await setup()
  await open(1)
  await menuOf("Note 1").click()
  await page.getByRole("menuitem", { name: /Hide side column/ }).click()
  await expect.element(column()).not.toBeInTheDocument()
  await expect.element(page.getByRole("textbox", { name: "Message" })).toHaveFocus()
})

test("a side view opened while the window is too narrow says when it will show", async () => {
  const { open } = await setup()
  await showFiles()
  await item("README.md").click()
  await expect.element(card()).toBeVisible()
  await page.viewport(1000, 900)
  await open(1)
  await expect.element(page.getByText(/once the window is wide enough/).first()).toBeVisible()
})

test("a session that comes back to its first working folder does not show the view closed by the move", async () => {
  const { server, open } = await setup()
  await open(1)
  await expect.element(body(1)).toBeVisible()

  const home = server.sessions.get("s1")!.workingFolder
  server.sideColumns.delete("s1")
  server.moveSession("s1", "/elsewhere")
  await expect.element(column()).not.toBeInTheDocument()
  const loads = server.callsOf("tab.getSideColumn")
  server.moveSession("s1", home)

  await expect.poll(() => server.callsOf("tab.getSideColumn")).toBeGreaterThan(loads)
  expect(column().query()).toBeNull()
})

test("a web page follows its card, which the column moves without resizing", async () => {
  // The width a resize stored, which the room left does not change.
  localStorage.setItem("ivin.size.sub-view-card", "500")
  const desktop = fakeDesktop()
  const { server, open, openView } = await setup()
  server.setUserSettings(openLinksIn("ivin"))
  await openView("s1", "browser/page", { url: "https://example.com", pageId: "p1" })
  const right = () => {
    const bounds = desktop.webPages.setBounds.mock.calls.at(-1)?.[1] as
      | { x: number; width: number }
      | null
      | undefined
    return bounds == null ? null : Math.round(bounds.x + bounds.width)
  }
  await expect.poll(right).toBe(1500)
  const cardWidth = () => card().element().getBoundingClientRect().width
  const width = cardWidth()

  await open(1)

  await expect.element(body(1)).toBeVisible()
  await expect.poll(right).toBe(Math.round(column().element().getBoundingClientRect().left))
  expect(cardWidth()).toBe(width)
})
