import { RegistryProvider } from "@effect/atom-react"
import { defaultSettings } from "@ivin/contracts/setting"
import {
  defineUi,
  WindowViewLayout,
  type OutsideSessionViewProps,
  type UiContext,
} from "@ivin/plugin-api/ui"
import { DateTime } from "effect"
import { useState } from "react"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { makeTestSession } from "../core/test-session.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { App } from "./app.tsx"

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

function Note({ params, placement }: OutsideSessionViewProps) {
  const [draft, setDraft] = useState("")
  return (
    <label>
      Note {JSON.stringify(params["id"])} in {placement}
      <input value={draft} onChange={(event) => setDraft(event.target.value)} />
    </label>
  )
}

function Board() {
  return (
    <WindowViewLayout sidebar={<p>board list</p>} sidebarLabel="Boards">
      <p>board body</p>
    </WindowViewLayout>
  )
}

const view = (
  name: string,
  placements: ReadonlyArray<"page" | "window" | "subView">,
  restore = true,
) => ({
  name,
  title: name,
  icon: "file",
  placements,
  defaultPlacement: placements[0]!,
  restore,
})

const placementSetting = (value: "page" | "window") => ({
  settings: defaultSettings,
  problem: null,
  pluginSettings: [
    {
      pluginId: "notes",
      pluginName: "Notes",
      key: "note.placement",
      type: "string" as const,
      default: "page",
      title: "note placement",
      description: "Where note opens.",
      values: ["page", "window"],
      value,
      ignored: false,
    },
  ],
})

const setup = async (placement?: "page" | "window") => {
  let context: UiContext | null = null
  const notes: UiPluginEntry = {
    manifest: {
      id: "notes",
      views: [
        view("note", ["page", "window"]),
        view("board", ["window"]),
        view("aside", ["subView"]),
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
      ctx.views.register("board", { component: Board, title: () => "Board" })
      ctx.views.register("aside", {
        component: () => null,
        title: ({ broken }) => (broken === true ? "Broken aside" : "Guarded aside"),
        useLive: ({ params }) => {
          if (params["broken"] === true) throw new Error("useLive failed")
          return {
            closing: { confirmation: { title: "Discard the aside?", confirmLabel: "Discard" } },
          }
        },
      })
    }),
  }
  const server = makeFakeServer({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.sessions.set("s1", makeTestSession({ id: "s1", projectPath: "/p", title: "Fix the cart" }))
  server.openTab("s1")
  if (placement !== undefined) server.setUserSettings(placementSetting(placement))
  await page.viewport(1280, 800)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <App plugins={[...builtinPlugins, notes]} />
    </RegistryProvider>,
  )
  await vi.waitFor(() => expect(context).not.toBeNull())
  await expect.element(page.getByRole("tab", { name: "Idle Fix the cart" })).toBeVisible()
  const openOutside = (name: string, id: number, where?: "page" | "window") =>
    context!.views.openOutsideSession(`notes/${name}`, { id }, where && { placement: where })
  return { server, context: context!, openOutside }
}

const tabs = () => page.getByRole("tablist", { name: "Open tabs" })

test("a page view opens as a tab of the project that fills the main area, beside the window's sidebar", async () => {
  const { server, openOutside } = await setup()

  expect(await openOutside("note", 1)).toBeUndefined()

  await expect.element(tabs().getByRole("tab", { name: "Note 1", selected: true })).toBeVisible()
  await expect.element(page.getByText("Note 1 in page")).toBeVisible()
  await expect
    .element(page.getByRole("complementary", { name: "Projects and sessions" }))
    .toBeVisible()
  expect(server.tabOrder("/p")).toHaveLength(2)
})

test("a page comes back as it was after another tab, and opening it again selects its tab", async () => {
  const { openOutside } = await setup()
  await openOutside("note", 1)
  await page.getByRole("textbox").fill("half a thought")

  await tabs().getByRole("tab", { name: "Idle Fix the cart" }).click()
  await expect.element(page.getByText("Note 1 in page")).not.toBeVisible()
  await openOutside("note", 1)

  await expect.element(page.getByRole("textbox")).toHaveValue("half a thought")
  expect(tabs().getByRole("tab").elements()).toHaveLength(2)
})

test("closing a page tab asks first when its view wants to, and selects the next tab", async () => {
  const { openOutside } = await setup()
  await openOutside("note", 9)

  await userEvent.keyboard(`{${mod}>}w{/${mod}}`)
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect.element(tabs().getByRole("tab", { name: "Note 9" })).toBeVisible()

  await userEvent.keyboard(`{${mod}>}w{/${mod}}`)
  await page.getByRole("button", { name: "Discard" }).click()
  await expect.element(tabs().getByRole("tab", { name: "Note 9" })).not.toBeInTheDocument()
  await expect
    .element(tabs().getByRole("tab", { name: "Idle Fix the cart", selected: true }))
    .toBeVisible()
})

test("a window view covers the whole window, and Escape gives the window and the focus back", async () => {
  const { openOutside } = await setup()
  const cart = tabs().getByRole("tab", { name: "Idle Fix the cart" })
  await cart.click()

  await openOutside("note", 1, "window")

  await expect.element(page.getByText("Note 1 in window")).toBeVisible()
  await expect.element(page.getByRole("heading", { name: "Note 1" })).toBeVisible()
  await expect.element(tabs()).not.toBeInTheDocument()
  await userEvent.keyboard("{Escape}")
  await expect.element(page.getByText("Note 1 in window")).not.toBeInTheDocument()
  await expect.element(cart).toHaveFocus()
})

test("the settings page and a window view replace each other", async () => {
  const { openOutside } = await setup()
  await openOutside("note", 1, "window")

  await userEvent.keyboard(`{${mod}>},{/${mod}}`)
  await expect.element(page.getByRole("navigation", { name: "Settings sections" })).toBeVisible()
  await expect.element(page.getByText("Note 1 in window")).not.toBeInTheDocument()

  await openOutside("note", 2, "window")
  await expect.element(page.getByText("Note 2 in window")).toBeVisible()
  await expect
    .element(page.getByRole("navigation", { name: "Settings sections" }))
    .not.toBeInTheDocument()
})

test("a view moves from a project tab to the whole window and back, with its params", async () => {
  const { openOutside } = await setup()
  await openOutside("note", 4)

  await tabs().getByRole("tab", { name: "Note 4" }).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Whole window" }).click()
  await expect.element(page.getByText("Note 4 in window")).toBeVisible()
  await expect.element(tabs().getByRole("tab", { name: "Note 4" })).not.toBeInTheDocument()

  await page.getByRole("button", { name: "Note 4" }).click()
  await page.getByRole("menuitem", { name: "Project tab" }).click()
  await expect.element(page.getByText("Note 4 in page")).toBeVisible()
  await expect.element(tabs().getByRole("tab", { name: "Note 4", selected: true })).toBeVisible()
})

test("the placement setting decides where a view outside any session opens", async () => {
  const { openOutside } = await setup("window")

  await openOutside("note", 1, "page")

  await expect.element(page.getByText("Note 1 in window")).toBeVisible()
})

test("each open method refuses the other's views and names the right one", async () => {
  const { context, openOutside } = await setup()

  expect(await context.views.open("s1", "notes/note", { id: 1 })).toEqual({
    text: "The view notes/note opens outside any session: open it with ctx.views.openOutsideSession.",
    retryable: false,
  })
  expect(await openOutside("aside", 1)).toEqual({
    text: "The view notes/aside opens in a session: open it with ctx.views.open.",
    retryable: false,
  })
})

test("the window view layout draws a resizable sidebar beside the view's main area", async () => {
  const { openOutside } = await setup()

  await openOutside("board", 1)

  await expect
    .element(page.getByRole("complementary", { name: "Boards" }))
    .toHaveTextContent("board list")
  await expect.element(page.getByText("board body")).toBeVisible()
  await expect.element(page.getByRole("separator", { name: "Resize the boards" })).toBeVisible()
})

test("another window view replaces the shown one once its close confirmation is accepted", async () => {
  const { openOutside } = await setup()
  await openOutside("note", 9, "window")

  const replacing = openOutside("note", 2, "window")
  await page.getByRole("button", { name: "Discard" }).click()
  await replacing

  await expect.element(page.getByText("Note 2 in window")).toBeVisible()
  await expect.element(page.getByText("Note 9 in window")).not.toBeInTheDocument()
})

test("a page opened while a window view shows closes that view, so the page is in sight", async () => {
  const { openOutside } = await setup()
  await openOutside("note", 1, "window")

  await openOutside("note", 2, "page")

  await expect.element(page.getByText("Note 2 in page")).toBeVisible()
  await expect.element(page.getByText("Note 1 in window")).not.toBeInTheDocument()
})

test("a view's useLive that throws leaves the window drawn, with its session still reachable", async () => {
  const { context } = await setup()
  vi.spyOn(console, "error").mockImplementation(() => {})
  await context.views.open("s1", "notes/aside", { broken: true })
  await expect
    .element(page.getByText("ivin could not draw the window", { exact: false }))
    .not.toBeInTheDocument()
  await expect.element(page.getByRole("tab", { name: "Idle Fix the cart" })).toBeVisible()
})

test("a view's useLive that throws leaves the other views of its session their live", async () => {
  const { context } = await setup()
  vi.spyOn(console, "error").mockImplementation(() => {})
  await context.views.open("s1", "notes/aside", { broken: true })
  await context.views.open("s1", "notes/aside", { broken: false })

  await page.getByRole("button", { name: "Close Guarded aside", includeHidden: true }).click()

  await expect.element(page.getByRole("button", { name: "Discard" })).toBeVisible()
})
