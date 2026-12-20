import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activatePlugin, makeTestSession, testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { Session, UiHost } from "@ivin/plugin-api/ui"
import { activate } from "./ui.tsx"

const session = (id: string, title: string) => makeTestSession({ id, title })

const mountSection = async (
  sessions: ReadonlyArray<Session>,
  openTabIds: ReadonlyArray<string>,
) => {
  const Section = activatePlugin(activate, "inactive-sessions")("sidebar.section")
  const opened: string[] = []
  const archived: string[] = []
  const archivedAll: string[][] = []
  const host: UiHost = {
    ...testUiHost,
    useSessions: () => sessions,
    useProjects: () => ({ projects: [], selectedPath: "/p" }),
    useTabs: () => openTabIds.map((sessionId) => ({ sessionId, projectPath: "/p" })),
    useOpenTab: () => (sessionId) => void opened.push(sessionId),
    useSessionActions: (session) => ({
      items: [{ label: "Archive", onSelect: () => void archived.push(session.id) }],
      failure: session.title === "Failed" ? "The session was not archived." : null,
    }),
    useAllSessionsActions: (sessions) => ({
      items: [
        { label: "Archive all", onSelect: () => void archivedAll.push(sessions.map((s) => s.id)) },
      ],
    }),
  }
  await render(
    <UiHostProvider host={host}>
      <Section />
    </UiHostProvider>,
  )
  return { opened, archived, archivedAll }
}

const fold = () => page.getByText(/^Inactive sessions/)
const rowTitles = () =>
  Array.from(document.querySelectorAll('[data-testid="inactive-session"]')).map(
    (row) => row.textContent,
  )

test("the section lists exactly the selected project's sessions without a tab, open by default and foldable", async () => {
  await mountSection(
    [
      session("s1", "Open one"),
      session("s2", "Closed one"),
      session("s3", "Closed two"),
      makeTestSession({ id: "s4", title: "Another project's", projectPath: "/other" }),
    ],
    ["s1"],
  )
  await expect.element(fold()).toBeVisible()
  await expect.element(page.getByText("2", { exact: true })).toBeVisible()
  await expect.element(page.getByText("Closed one")).toBeVisible()
  expect(rowTitles().map((title) => title?.includes("Closed"))).toEqual([true, true])
  expect(page.getByText("Open one").query()).toBeNull()
  expect(page.getByText("Another project's").query()).toBeNull()

  await fold().click()
  await expect.element(page.getByText("Closed one")).not.toBeInTheDocument()

  await fold().click()
  await expect.element(page.getByText("Closed one")).toBeVisible()
})

test("at most five inactive sessions show at first, with a button for the rest", async () => {
  await mountSection(
    Array.from({ length: 7 }, (_, i) => session(`s${i + 1}`, `Closed ${i + 1}`)),
    [],
  )
  expect(rowTitles()).toHaveLength(5)
  await expect.element(page.getByRole("button", { name: "Show 2 more" })).toBeVisible()

  await page.getByRole("button", { name: "Show 2 more" }).click()
  expect(rowTitles()).toHaveLength(7)
  await expect.element(page.getByRole("button", { name: "Show fewer" })).toBeVisible()

  await page.getByRole("button", { name: "Show fewer" }).click()
  expect(rowTitles()).toHaveLength(5)
})

test("clicking an inactive session opens its tab", async () => {
  const { opened } = await mountSection([session("s1", "Closed one")], [])
  await page.getByText("Closed one").click()

  expect(opened).toEqual(["s1"])
})

test("the section is absent when every session has a tab", async () => {
  await mountSection([session("s1", "Open one")], ["s1"])
  expect(fold().query()).toBeNull()
})

test("an inactive session's menu archives it, and a failure shows under its row", async () => {
  const { archived } = await mountSection([session("s1", "Closed"), session("s2", "Failed")], [])

  await page.getByText("Closed").hover()
  await page.getByRole("button", { name: "Actions for Closed" }).click()
  await page.getByRole("menuitem", { name: "Archive" }).click()

  expect(archived).toEqual(["s1"])
  await expect.element(page.getByRole("alert")).toHaveTextContent("The session was not archived.")
})

test("a right click on an inactive session opens its menu", async () => {
  const { archived } = await mountSection([session("s1", "Closed")], [])

  await page.getByText("Closed").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Archive" }).click()

  expect(archived).toEqual(["s1"])
})

test("the heading's menu acts on every inactive session, folded or not", async () => {
  const { archivedAll } = await mountSection(
    [session("s1", "Open one"), session("s2", "Closed one"), session("s3", "Closed two")],
    ["s1"],
  )
  await fold().click()
  await fold().hover()
  await page.getByRole("button", { name: "Actions for the inactive sessions" }).click()
  await page.getByRole("menuitem", { name: "Archive all" }).click()

  expect(archivedAll).toEqual([["s2", "s3"]])
  await expect.element(page.getByText("Closed one")).not.toBeInTheDocument()
})
