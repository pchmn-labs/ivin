import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activatePlugin, makeTestSession, testDateTime, testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { Tab, UiHost } from "@ivin/plugin-api/ui"
import { activate } from "./ui.tsx"

type Status = ReturnType<UiHost["useSessionListStatus"]>

const mountPanel = async (status: Partial<Status>, withSession: boolean | "tab-only" = false) => {
  const Panel = activatePlugin(activate, "sessions")("sidebar.panel")
  const retry = vi.fn()
  const session = makeTestSession({ id: "s1", title: "Fix the export" })
  const host: UiHost = {
    ...testUiHost,
    useProjects: () => ({
      projects: [
        { path: "/p", name: "p", lastOpenedAt: testDateTime(0), folders: ["/p"], workspace: false },
      ],
      selectedPath: "/p",
    }),
    useSessions: () => (withSession === true ? [session] : []),
    useTabs: () => (withSession ? [{ sessionId: "s1", projectPath: "/p" }] : []),
    useSessionListStatus: () => ({ loaded: true, failed: false, retry, ...status }),
  }
  await render(
    <UiHostProvider host={host}>
      <Panel />
    </UiHostProvider>,
  )
  return { retry }
}

test("while the sessions load, the list shows placeholder rows and no empty message", async () => {
  await mountPanel({ loaded: false })
  await expect
    .element(page.getByRole("region", { name: "Sessions" }))
    .toHaveAttribute("aria-busy", "true")
  expect(page.getByText(/No session/).query()).toBeNull()
})

test("sessions that fail to load say so, with Retry", async () => {
  const { retry } = await mountPanel({ loaded: false, failed: true })
  await expect.element(page.getByText("The sessions could not be loaded.")).toBeVisible()
  expect(page.getByText(/No session/).query()).toBeNull()

  await page.getByRole("button", { name: "Retry" }).click()
  expect(retry).toHaveBeenCalledTimes(1)
})

test("a failure after the list loaded keeps its rows under a notice", async () => {
  const { retry } = await mountPanel({ failed: true }, true)
  await expect.element(page.getByText("Sessions may be out of date.")).toBeVisible()
  await expect.element(page.getByText("Fix the export")).toBeVisible()

  await page.getByRole("button", { name: "Retry" }).click()
  expect(retry).toHaveBeenCalledTimes(1)
})

test("tabs that arrive before their sessions show placeholder rows, not an empty panel", async () => {
  await mountPanel({}, "tab-only")
  await expect
    .element(page.getByRole("region", { name: "Sessions" }))
    .toHaveAttribute("aria-busy", "true")
})

test("with no open session, the Sessions heading still runs Go to session", async () => {
  const runCommand = vi.fn()
  const Panel = activatePlugin(activate, "sessions")("sidebar.panel")
  await render(
    <UiHostProvider host={{ ...testUiHost, useRunCommand: () => runCommand }}>
      <Panel />
    </UiHostProvider>,
  )
  await page
    .getByRole("region", { name: "Sessions" })
    .getByRole("button", { name: "Go to session" })
    .click()
  expect(runCommand).toHaveBeenCalledWith("session.goTo")
})

test("a group's sessions show under its name, and one with no open session does not show", async () => {
  const Panel = activatePlugin(activate, "sessions")("sidebar.panel")
  const tabOf = (sessionId: string) => ({ sessionId, projectPath: "/p" })
  const board = { view: "notes/board", params: {}, projectPath: "/p" }
  const group = (name: string, tabs: ReadonlyArray<Tab>) =>
    ({ id: name, name, color: "blue", folded: false, tabs }) as const
  const drawn: Array<string> = []
  const host: UiHost = {
    ...testUiHost,
    useProjects: () => ({
      projects: [
        { path: "/p", name: "p", lastOpenedAt: testDateTime(0), folders: ["/p"], workspace: false },
      ],
      selectedPath: "/p",
    }),
    useSessions: () => ["s1", "s2"].map((id) => makeTestSession({ id, title: id })),
    useTabs: () => [tabOf("s1"), tabOf("s2"), board],
    useTabGroups: () => [group("Checkout", [tabOf("s2")]), group("Pages", [board])],
    components: {
      ...testUiHost.components,
      TabGroup: ({ group: { name }, children }) => {
        drawn.push(name)
        return (
          <li aria-label={name}>
            <ul>{children}</ul>
          </li>
        )
      },
    },
  }
  await render(
    <UiHostProvider host={host}>
      <Panel />
    </UiHostProvider>,
  )

  const checkout = page.getByRole("listitem", { name: "Checkout" })
  await expect.element(checkout.getByTestId("session-title")).toHaveTextContent("s2")
  expect(new Set(drawn)).toEqual(new Set(["Checkout"]))
})

test("a Shift + click takes the rows shown, not those of a folded group, and opens nothing", async () => {
  const Panel = activatePlugin(activate, "sessions")("sidebar.panel")
  const tabOf = (sessionId: string) => ({ sessionId, projectPath: "/p" })
  const openTab = vi.fn()
  const click = vi.fn(() => true)
  const host: UiHost = {
    ...testUiHost,
    useProjects: () => ({
      projects: [
        { path: "/p", name: "p", lastOpenedAt: testDateTime(0), folders: ["/p"], workspace: false },
      ],
      selectedPath: "/p",
    }),
    useSessions: () => ["s1", "s2", "s3"].map((id) => makeTestSession({ id, title: id })),
    useTabs: () => ["s1", "s2", "s3"].map(tabOf),
    useTabGroups: () => [
      { id: "g", name: "Checkout", color: "blue", folded: true, tabs: [tabOf("s2")] },
    ],
    useOpenTab: () => openTab,
    useTabSelection: () => ({ tabs: [], click, end: () => {}, menu: [] }),
    components: { ...testUiHost.components, TabGroup: () => null },
  }
  await render(
    <UiHostProvider host={host}>
      <Panel />
    </UiHostProvider>,
  )
  await page.getByText("s3").click({ modifiers: ["Shift"] })

  expect(click).toHaveBeenCalledWith(tabOf("s3"), expect.objectContaining({ shiftKey: true }), [
    tabOf("s1"),
    tabOf("s3"),
  ])
  expect(openTab).not.toHaveBeenCalled()
})
