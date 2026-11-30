import { RegistryProvider } from "@effect/atom-react"
import type { Harness, SessionStatus } from "@ivin/contracts/session"
import { defaultSettings } from "@ivin/contracts/setting"
import { DateTime } from "effect"
import type { ReactNode } from "react"
import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { useKeyboardHandler } from "../../keybinding/hooks/use-keyboard-handler.ts"
import { TabBar } from "./tab-bar.tsx"

function WithKeys({ children }: { children: ReactNode }) {
  useKeyboardHandler()
  return children
}

const setup = async (
  status: SessionStatus,
  options: {
    stopAgentOnClose?: boolean
    newTabPosition?: "end" | "afterCurrent"
    harness?: Harness
    others?: ReadonlyArray<string>
    terminals?: ReadonlyArray<{ title: string; busy: boolean }>
  } = {},
) => {
  const server = makeFakeServer({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  if (options.stopAgentOnClose === false || options.newTabPosition) {
    server.setUserSettings({
      settings: {
        ...defaultSettings,
        tabs: {
          stopAgentOnClose: options.stopAgentOnClose ?? defaultSettings.tabs.stopAgentOnClose,
          newTabPosition: options.newTabPosition ?? defaultSettings.tabs.newTabPosition,
        },
      },
      problem: null,
    })
  }
  server.sessions.set(
    "s1",
    makeTestSession({
      id: "s1",
      title: "Fix the login",
      status,
      harness: options.harness ?? "claude",
    }),
  )
  for (const title of options.others ?? []) {
    server.sessions.set(title, makeTestSession({ id: title, projectPath: "/p", title }))
    server.openTab(title)
  }
  server.openTab("s1")
  for (const terminal of options.terminals ?? []) server.terminals.add("s1", terminal)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <WithKeys>
        <TabBar projectPath="/p" />
      </WithKeys>
    </RegistryProvider>,
  )
  await expect.element(page.getByTestId("tab").first()).toBeVisible()
  return server
}

const closeTab = async () => {
  await page.getByTestId("tab").hover()
  await page.getByTestId("tab-close").click()
}
const mod = isMac() ? "Meta" : "Control"
const confirmation = () => page.getByRole("dialog", { name: "Close the tab and stop its agent?" })

test("closing the tab of a working agent asks first, and Cancel keeps the tab and the agent", async () => {
  const server = await setup("working")
  await closeTab()
  await expect.element(confirmation()).toBeVisible()

  await page.getByRole("button", { name: "Cancel" }).click()

  await expect.element(confirmation()).not.toBeInTheDocument()
  await expect.element(page.getByTestId("tab")).toBeVisible()
  expect(server.tabOrder("/p")).toEqual(["s1"])
  expect(server.sessions.get("s1")?.status).toBe("working")
})

test("confirming closes the tab and stops the agent", async () => {
  const server = await setup("waiting")
  await closeTab()
  await page.getByRole("button", { name: "Stop and close" }).click()

  await expect.element(page.getByTestId("tab")).not.toBeInTheDocument()
  expect(server.sessions.get("s1")?.status).toBe("idle")
})

test.each([
  ["an idle agent", "idle" as const, {}],
  ["a working agent when stopping is turned off", "working" as const, { stopAgentOnClose: false }],
])("closing the tab of %s asks nothing", async (_, status, options) => {
  const server = await setup(status, options)
  await closeTab()

  await expect.element(page.getByTestId("tab")).not.toBeInTheDocument()
  expect(confirmation().query()).toBeNull()
  expect(server.sessions.get("s1")?.status).toBe(status)
})

test("closing the tab of a session in background asks before it stops the tasks", async () => {
  await setup("in_background")

  await closeTab()
  await expect.element(confirmation()).toBeVisible()
})

const setupTerminals = (terminals: ReadonlyArray<{ title: string; busy: boolean }>) =>
  setup("idle", { terminals })
const terminalConfirmation = () =>
  page.getByRole("dialog", { name: "Close the tab and stop its terminals?" })

test("closing a tab whose terminals run a process asks first, naming them, and Cancel keeps the tab", async () => {
  const server = await setupTerminals([
    { title: "vite", busy: true },
    { title: "zsh", busy: false },
    { title: "vitest", busy: true },
  ])
  await closeTab()
  const dialog = terminalConfirmation()
  await expect.element(dialog).toBeVisible()
  await expect
    .element(dialog.getByText("These terminals are still running and stop:"))
    .toBeVisible()
  expect(
    dialog
      .getByRole("listitem")
      .elements()
      .map((item) => item.textContent),
  ).toEqual(["vite", "vitest"])

  await page.getByRole("button", { name: "Cancel" }).click()
  await expect.element(dialog).not.toBeInTheDocument()
  expect(server.tabOrder("/p")).toEqual(["s1"])
})

test("confirming the stop of a tab's terminals closes the tab", async () => {
  const server = await setupTerminals([
    { title: "vite", busy: true },
    { title: "pnpm", busy: true },
  ])
  await closeTab()
  await terminalConfirmation().getByRole("button", { name: "Stop and close" }).click()

  await expect.element(page.getByTestId("tab")).not.toBeInTheDocument()
  expect(server.tabOrder("/p")).toEqual([])
})

test("closing a tab whose terminals are all idle asks nothing", async () => {
  const server = await setupTerminals([{ title: "zsh", busy: false }])
  await closeTab()

  await expect.element(page.getByTestId("tab")).not.toBeInTheDocument()
  expect(page.getByRole("dialog").query()).toBeNull()
  expect(server.tabOrder("/p")).toEqual([])
})

test("Ctrl+Shift+PageUp and PageDown move the selected tab one place, and stop at either end", async () => {
  const server = await setup("idle", { others: ["a", "b"] })
  expect(server.tabOrder("/p")).toEqual(["a", "b", "s1"])

  await userEvent.keyboard("{Control>}{Shift>}{PageUp}{/Shift}{/Control}")
  await expect.poll(() => server.tabOrder("/p")).toEqual(["a", "s1", "b"])
  await userEvent.keyboard("{Control>}{Shift>}{PageUp}{PageUp}{/Shift}{/Control}")
  await expect.poll(() => server.tabOrder("/p")).toEqual(["s1", "a", "b"])
  await userEvent.keyboard("{Control>}{Shift>}{PageDown}{/Shift}{/Control}")
  await expect.poll(() => server.tabOrder("/p")).toEqual(["a", "s1", "b"])
})

test("mod+W closes the selected tab, and asks first when its agent works", async () => {
  await setup("working", { others: ["a"] })
  await userEvent.keyboard(`{${mod}>}w{/${mod}}`)
  await expect.element(confirmation()).toBeVisible()
  await page.getByRole("button", { name: "Stop and close" }).click()
  await expect.element(page.getByTestId("tab-title")).toHaveTextContent("a")

  await userEvent.keyboard(`{${mod}>}w{/${mod}}`)
  await expect.element(page.getByTestId("tab")).not.toBeInTheDocument()
})

test("the tab list holds only tabs: its close buttons are out of the Tab order and hidden from screen readers", async () => {
  await setup("idle", { others: ["a"] })
  const list = page.getByRole("tablist", { name: "Open sessions" }).element()
  for (const close of list.querySelectorAll("[data-testid=tab-close]")) {
    expect(close.getAttribute("tabindex")).toBe("-1")
    expect(close.closest("[aria-hidden=true]")).not.toBeNull()
  }
  expect(page.getByRole("button", { name: /^Close / }).query()).toBeNull()
})

const selectA = async () => {
  await page.getByRole("tab", { name: /Idle a/ }).click()
  await expect
    .element(page.getByRole("tab", { name: /Idle a/ }))
    .toHaveAttribute("aria-selected", "true")
}

test("mod+T starts a session whose tab goes at the end of the bar", async () => {
  const server = await setup("idle", { others: ["a", "b"] })
  await selectA()
  await userEvent.keyboard(`{${mod}>}t{/${mod}}`)
  await expect.poll(() => server.tabOrder("/p").length).toBe(4)
  expect(server.tabOrder("/p").slice(0, 3)).toEqual(["a", "b", "s1"])
})

test("mod+T puts the new tab after the selected one when the setting says so", async () => {
  const server = await setup("idle", { others: ["a", "b"], newTabPosition: "afterCurrent" })
  await selectA()
  await userEvent.keyboard(`{${mod}>}t{/${mod}}`)
  await expect.poll(() => server.tabOrder("/p").length).toBe(4)
  const order = server.tabOrder("/p")
  expect(order[0]).toBe("a")
  expect(order[1]).not.toBe("b")
  expect(order.slice(2)).toEqual(["b", "s1"])
})

test("the new session button of the tab bar follows the same setting", async () => {
  const server = await setup("idle", { others: ["a", "b"], newTabPosition: "afterCurrent" })
  await selectA()
  await page.getByRole("button", { name: "New session" }).click()
  await expect.poll(() => server.tabOrder("/p").length).toBe(4)
  expect(server.tabOrder("/p").slice(2)).toEqual(["b", "s1"])
})
