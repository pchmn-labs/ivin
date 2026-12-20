import { RegistryProvider } from "@effect/atom-react"
import { DateTime } from "effect"
import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { defineUi } from "@ivin/plugin-api/ui"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { SidebarPanels } from "../../../app/test-sidebar-panels.tsx"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import type { UiPluginEntry } from "../../plugin/atoms/activate-plugin.ts"
import { TabBar } from "../../tab/ui/tab-bar.tsx"
import { SessionCards } from "./session-card.tsx"

// A section for the sessions whose title starts with "Has", nothing for the others.
const cardPlugin: UiPluginEntry = {
  manifest: { id: "test-card" },
  activate: defineUi((ctx) => {
    ctx.slots.add("session.card", ({ session }) =>
      session.title.startsWith("Has") ? <p>Section of {session.title}</p> : null,
    )
  }),
}

const setup = async () => {
  // Wide enough for the card to open beside the rows without covering the next one.
  await page.viewport(1200, 800)
  const server = makeFakeServer({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  for (const [id, title] of [
    ["s1", "Has one"],
    ["s2", "Has two"],
    ["s3", "Plain"],
  ] as const) {
    server.sessions.set(id, makeTestSession({ id, title, projectPath: "/p" }))
    server.openTab(id)
  }
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={[...builtinPlugins, cardPlugin]}>
        <SessionCards>
          <SidebarPanels />
          <TabBar projectPath="/p" />
        </SessionCards>
      </PluginsProvider>
    </RegistryProvider>,
  )
  // A hover before the rows settle lands on whichever row moved under the pointer.
  await expect.element(page.getByRole("button", { name: /Plain/ })).toBeVisible()
  await expect.element(page.getByRole("tab", { name: /Plain/ })).toBeVisible()
  // Chrome hovers whatever is drawn under a still pointer, so park it on no trigger first.
  await userEvent.hover(page.getByRole("heading", { name: /Sessions/ }))
  await expect.element(page.getByText(/^Section of/)).not.toBeInTheDocument()
}

const cards = () => document.querySelectorAll('[data-testid="session-card"]')

test("hovering a session's row opens a card with the section the plugins contribute", async () => {
  await setup()
  await page.getByTestId("session-item").nth(0).hover()
  await expect.element(page.getByText("Section of Has one")).toBeVisible()
})

test("hovering a session's tab opens its card too", async () => {
  await setup()
  await page.getByTestId("tab").nth(1).hover()
  await expect.element(page.getByText("Section of Has two")).toBeVisible()
})

test("the card opens on a session no plugin adds a section to, with the session's summary", async () => {
  await setup()
  await page.getByTestId("session-item").nth(2).hover()
  await expect.element(page.getByTestId("session-card")).toBeVisible()
  await expect.element(page.getByTestId("session-card").getByText("Plain")).toBeVisible()
  await expect.element(page.getByText(/^Section of/)).not.toBeInTheDocument()
})

test("the summary names the session's branch and working folder", async () => {
  await setup()
  await page.getByTestId("tab").nth(0).hover()
  const card = page.getByTestId("session-card")
  await expect.element(card.getByText("Has one", { exact: true })).toBeVisible()
  await expect.element(card.getByText("main")).toBeVisible()
  await expect.element(card.getByText("/p", { exact: true })).toBeVisible()
})

test("one card moves to another row hovered while it is open", async () => {
  await setup()
  await page.getByTestId("session-item").nth(0).hover()
  await expect.element(page.getByText("Section of Has one")).toBeVisible()

  await page.getByTestId("session-item").nth(1).hover()
  await expect.element(page.getByText("Section of Has two")).toBeVisible()
  await expect.element(page.getByText("Section of Has one")).not.toBeInTheDocument()
  expect(cards()).toHaveLength(1)
})

test("Escape closes a hovered card and leaves the key to the shortcuts", async () => {
  await setup()
  await page.getByTestId("tab").nth(1).hover()
  await expect.element(page.getByText("Section of Has two")).toBeVisible()
  let prevented: boolean | undefined
  const listen = (event: KeyboardEvent) => {
    prevented = event.defaultPrevented
  }
  window.addEventListener("keydown", listen)
  await userEvent.keyboard("{Escape}")
  window.removeEventListener("keydown", listen)
  await expect.element(page.getByText("Section of Has two")).not.toBeInTheDocument()
  expect(prevented).toBe(false)
})
