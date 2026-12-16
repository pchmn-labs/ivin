import { defaultSettings } from "@ivin/contracts/setting"
import { DateTime } from "effect"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { makeTestSession } from "../core/test-session.ts"
import { mountApp } from "./test-app.tsx"
import { firePointer } from "../core/components/drag-reorder/test-pointer.ts"

const openSessions = () => page.getByRole("tablist", { name: "Open tabs" })
const mac = navigator.platform.includes("Mac")
const mod = mac ? "Meta" : "Control"

const mountWithSessions = async (
  titles: readonly [string, string] = ["First", "Second"],
  options: { otherProject?: boolean; layout?: "rail" } = {},
) => {
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  for (const [id, title] of [
    ["s1", titles[0]],
    ["s2", titles[1]],
  ] as const) {
    server.sessions.set(
      id,
      makeTestSession({ id, title, projectPath: "/dev/ivin", workingFolder: "/dev/ivin" }),
    )
  }
  server.openTab("s1")
  server.openTab("s2")
  if (options.otherProject) {
    server.openProject("/dev/other")
    server.openProject("/dev/ivin")
  }
  if (options.layout !== undefined) {
    server.setUserSettings({
      settings: { ...defaultSettings, sidebar: { layout: options.layout } },
      problem: null,
    })
  }
  await mountApp(server)
  return server
}

test("the sidebar card holds the project and its sessions, and the toggle hides it", async () => {
  await mountWithSessions()
  await expect.element(page.getByRole("complementary")).toBeVisible()
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")

  await page.getByRole("button", { name: "Toggle sidebar" }).click()
  await expect.element(page.getByRole("complementary")).not.toBeInTheDocument()
  await expect.element(page.getByRole("button", { name: "Toggle sidebar" })).toBeVisible()

  await userEvent.keyboard(`{${mod}>}\\{/${mod}}`)
  await expect.element(page.getByRole("complementary")).toBeVisible()
})

test("keybindings.json moves the sidebar toggle to mod+b while the app runs", async () => {
  const server = await mountWithSessions()
  await expect.element(page.getByRole("complementary")).toBeVisible()
  server.setUserKeybindings({
    keybindings: [
      { key: "mod+b", command: "sidebar.toggle", when: null },
      { key: "mod+\\", command: "-sidebar.toggle", when: null },
    ],
    problem: null,
  })
  await page.getByRole("button", { name: "Toggle sidebar" }).hover()
  await expect
    .element(page.getByText(mac ? "Toggle sidebar (⌘B)" : "Toggle sidebar (Ctrl+B)"))
    .toBeVisible()

  await userEvent.keyboard(`{${mod}>}\\{/${mod}}`)
  await expect.element(page.getByRole("complementary")).toBeVisible()
  await userEvent.keyboard(`{${mod}>}b{/${mod}}`)
  await expect.element(page.getByRole("complementary")).not.toBeInTheDocument()
})

test("an invalid keybindings.json is reported and keeps the previous keybindings", async () => {
  const server = await mountWithSessions()
  const moved = [
    { key: "mod+b", command: "sidebar.toggle", when: null },
    { key: "mod+\\", command: "-sidebar.toggle", when: null },
  ]
  server.setUserKeybindings({ keybindings: moved, problem: null })
  server.setUserKeybindings({ keybindings: moved, problem: { reason: "notJson", entry: null } })
  await expect
    .element(page.getByRole("alert").getByText(/keybindings\.json is not valid JSON\./))
    .toBeVisible()

  await userEvent.keyboard(`{${mod}>}b{/${mod}}`)
  await expect.element(page.getByRole("complementary")).not.toBeInTheDocument()

  server.setUserKeybindings({ keybindings: [], problem: null })
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
})

test("back and forward walk the sessions opened in this window", async () => {
  await mountWithSessions()
  const back = page.getByRole("button", { name: "Back" })
  const forward = page.getByRole("button", { name: "Forward" })
  await expect.element(back).toBeDisabled()

  await page
    .getByTestId("session-item")
    .filter({ hasText: "First" })
    .getByRole("button")
    .first()
    .click()
  await expect
    .element(openSessions().getByRole("tab", { name: /First/ }))
    .toHaveAttribute("aria-selected", "true")
  await page
    .getByTestId("session-item")
    .filter({ hasText: "Second" })
    .getByRole("button")
    .first()
    .click()
  await expect
    .element(openSessions().getByRole("tab", { name: /Second/ }))
    .toHaveAttribute("aria-selected", "true")
  await back.click()
  await expect
    .element(openSessions().getByRole("tab", { name: /First/ }))
    .toHaveAttribute("aria-selected", "true")
  await expect.element(forward).toBeEnabled()
  await forward.click()
  await expect
    .element(openSessions().getByRole("tab", { name: /Second/ }))
    .toHaveAttribute("aria-selected", "true")
})

// Where mod is Ctrl, mod+[ is ctrl+mod+[, which switches projects.
test.skipIf(!mac)(
  "with the Back and Forward buttons off, mod+[ and mod+] still walk the sessions",
  async () => {
    const server = await mountWithSessions()
    server.setUserSettings({
      settings: {
        ...defaultSettings,
        window: { ...defaultSettings.window, historyButtons: false },
      },
      problem: null,
    })
    await expect.element(page.getByRole("button", { name: "Back" })).not.toBeInTheDocument()
    const selected = (title: RegExp) =>
      expect
        .element(openSessions().getByRole("tab", { name: title }))
        .toHaveAttribute("aria-selected", "true")

    await openSessions().getByRole("tab", { name: /First/ }).click()
    await selected(/First/)
    await openSessions()
      .getByRole("tab", { name: /Second/ })
      .click()
    await selected(/Second/)
    await userEvent.keyboard(`{${mod}>}[[{/${mod}}`)
    await selected(/First/)
    await userEvent.keyboard(`{${mod}>}]{/${mod}}`)
    await selected(/Second/)
  },
)

test("the search button on the Sessions heading opens Go to session", async () => {
  await mountWithSessions()
  await page
    .getByRole("region", { name: "Sessions" })
    .getByRole("button", { name: "Go to session" })
    .click()
  await expect.element(page.getByRole("dialog")).toBeVisible()
})

test("the rail's project button badge counts the sessions waiting on the user", async () => {
  const server = await mountWithSessions(undefined, { layout: "rail" })
  // The window draws the strip until the settings arrive.
  await expect.element(page.getByRole("navigation", { name: "Projects" })).toBeVisible()
  await vi.waitFor(() => expect(page.getByTestId("project-waiting").query()).toBeNull())
  server.setStatus("s1", "waiting")
  server.setStatus("s2", "waiting")
  await expect.element(page.getByTestId("project-waiting")).toHaveTextContent("2")
})

test("each tab shows its session, closes on its button, and the bar reorders by drag", async () => {
  const server = await mountWithSessions()
  const tabs = openSessions().getByRole("tab")
  await expect.element(tabs).toHaveLength(2)
  await expect
    .element(openSessions().getByRole("tab", { name: /Second/ }))
    .toHaveAttribute("aria-selected", "true")

  const items = document.querySelectorAll<HTMLElement>('[data-testid="tab"]')
  const start = items[1]!.getBoundingClientRect().left + 10
  firePointer(items[1]!, "pointerdown", { clientX: start })
  firePointer(window, "pointermove", { clientX: start - 400 })
  firePointer(window, "pointerup", { clientX: start - 400 })
  await vi.waitFor(() => expect(server.tabOrder("/dev/ivin")).toEqual(["s2", "s1"]))

  await openSessions()
    .getByRole("tab", { name: /Second/ })
    .hover()
  await page.getByRole("button", { name: "Close Second", includeHidden: true }).click()
  await expect.element(tabs).toHaveLength(1)
  await openSessions().getByRole("tab", { name: /First/ }).hover()
  await page.getByRole("button", { name: "Close First", includeHidden: true }).click()
  await expect.element(page.getByRole("main").getByText(/No session open/)).toBeVisible()
})

test("picking another project shows its own tabs, and closing a project drops it", async () => {
  await mountWithSessions(["First", "Second"], { otherProject: true })
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  await page.getByRole("button", { name: "other" }).click()
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("other")
  await expect.element(page.getByRole("main").getByText(/No session open/)).toBeVisible()
  await page.getByRole("button", { name: "ivin" }).click()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)

  await expect
    .element(page.getByRole("button", { name: "ivin" }))
    .toHaveAttribute("aria-current", "true")
  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Close ivin" }).click()
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("other")
  await expect.element(page.getByRole("main").getByText(/No session open/)).toBeVisible()
})

test("the plus after the tabs starts a session, and arrow keys walk the tabs", async () => {
  const server = await mountWithSessions()
  await page.getByRole("button", { name: "New session" }).first().click()
  await vi.waitFor(() => expect(server.sessions.size).toBe(3))

  await openSessions().getByRole("tab").first().click()
  // A click hands the focus to the composer, so the arrow keys start from a focused tab.
  ;(openSessions().getByRole("tab").first().element() as HTMLElement).focus()
  await userEvent.keyboard("{ArrowRight}")
  await expect
    .element(openSessions().getByRole("tab").nth(1))
    .toHaveAttribute("aria-selected", "true")
  await userEvent.keyboard("{ArrowLeft}")
  await expect
    .element(openSessions().getByRole("tab").first())
    .toHaveAttribute("aria-selected", "true")

  await page.getByRole("main").getByRole("button", { name: "New session" }).click()
  await vi.waitFor(() => expect(server.sessions.size).toBe(4))
  await expect.element(openSessions().getByRole("tab")).toHaveLength(4)
})

test("tabs shrink together when the bar runs out of room, down to a minimum", async () => {
  await page.viewport(1400, 800)
  await mountWithSessions(["Crée un fichier", "Lance la commande echo bonjour avec Bash"])
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  const width = () =>
    document.querySelector<HTMLElement>('[data-testid="tab"]')!.getBoundingClientRect().width
  const roomy = width()

  await page.viewport(780, 800)
  await vi.waitFor(() => expect(width()).toBeLessThan(roomy))
  const narrow = width()

  await page.viewport(300, 800)
  await vi.waitFor(() => expect(width()).toBeLessThan(narrow))
  expect(width()).toBe(180)
})

test("a middle click on a tab closes it without selecting it", async () => {
  await page.viewport(1400, 800)
  const server = await mountWithSessions()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)

  await openSessions().getByRole("tab", { name: /First/ }).click({ button: "middle" })

  await expect.element(openSessions().getByRole("tab")).toHaveLength(1)
  await vi.waitFor(() => expect(server.tabOrder("/dev/ivin")).toEqual(["s2"]))
  await expect
    .element(openSessions().getByRole("tab", { name: /Second/ }))
    .toHaveAttribute("aria-selected", "true")
})

test("a key keybindings.json gives that ivin cannot read is reported", async () => {
  const server = await mountWithSessions()
  server.setUserKeybindings({
    keybindings: [{ key: "hyper+b", command: "sidebar.toggle", when: null }],
    problem: null,
  })
  await expect
    .element(
      page.getByRole("alert").getByText(/keys ivin cannot read, which do nothing: "hyper\+b"/),
    )
    .toBeVisible()
})

test("a session that was not created shows why, and Retry creates it", async () => {
  const server = await mountWithSessions()
  server.failNextCall("session.create")
  await page.getByRole("main").getByRole("button", { name: "New session" }).click()
  const alert = page.getByRole("alert")
  await expect.element(alert.getByText("The session was not created.")).toBeVisible()
  expect(server.errorReports.map((report) => report.action)).toContain("session.create")

  await alert.getByRole("button", { name: "Retry" }).click()
  await vi.waitFor(() => expect(server.sessions.size).toBe(3))
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(3)
})

test("a folder that was not opened shows why, and Retry opens the same folder", async () => {
  Object.defineProperty(window, "ivin", {
    configurable: true,
    value: { pickFolder: () => Promise.resolve("/dev/other") },
  })
  const server = await mountWithSessions()
  server.failNextCall("project.open")
  await page.getByRole("button", { name: "Open folder…" }).click()
  const alert = page.getByRole("alert")
  await expect.element(alert.getByText("The folder was not opened.")).toBeVisible()
  expect(server.errorReports.map((report) => report.action)).toContain("project.open")

  await alert.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("other")
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
})

test("a folder in no trusted project asks to be trusted before it opens, and Trust opens it", async () => {
  Object.defineProperty(window, "ivin", {
    configurable: true,
    value: { pickFolder: () => Promise.resolve("/dev/other") },
  })
  const server = await mountWithSessions()
  server.untrustedProjects.add("/dev/other")
  await page.getByRole("button", { name: "Open folder…" }).click()
  const dialog = page.getByRole("dialog")
  await expect.element(dialog.getByText("Trust “other”?")).toBeVisible()
  await expect.element(dialog.getByText("/dev/other")).toBeVisible()
  await expect.element(dialog.getByRole("button", { name: "Cancel" })).toHaveFocus()
  await expect.element(page.getByTestId("project-name")).not.toHaveTextContent("other")

  await dialog.getByRole("button", { name: "Trust and open" }).click()
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("other")
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument()
  expect(server.untrustedProjects.has("/dev/other")).toBe(false)
})

test("a workspace with untrusted folders asks once, listing them, and Trust opens it", async () => {
  Object.defineProperty(window, "ivin", {
    configurable: true,
    value: { pickFolder: () => Promise.resolve("/dev/ws/ivin.code-workspace") },
  })
  const server = await mountWithSessions()
  server.untrustedProjects.add("/dev/ws/ivin.code-workspace")
  server.workspaceFolders.set("/dev/ws/ivin.code-workspace", ["/dev/api", "/dev/web"])
  await page.getByRole("button", { name: "Open folder…" }).click()
  const dialog = page.getByRole("dialog")
  await expect.element(dialog.getByText("Trust 2 folders of “ivin.code-workspace”?")).toBeVisible()
  await expect.element(dialog.getByText(/\/dev\/api/)).toBeVisible()
  await expect.element(dialog.getByText(/\/dev\/web/)).toBeVisible()

  await dialog.getByRole("button", { name: "Trust", exact: true }).click()
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument()
  expect(server.untrustedProjects.has("/dev/ws/ivin.code-workspace")).toBe(false)
})

test("cancelling the trust dialog leaves the folder unopened and shows no error", async () => {
  Object.defineProperty(window, "ivin", {
    configurable: true,
    value: { pickFolder: () => Promise.resolve("/dev/other") },
  })
  const server = await mountWithSessions()
  server.untrustedProjects.add("/dev/other")
  await page.getByRole("button", { name: "Open folder…" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument()
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument()
  await expect.element(page.getByTestId("project-name")).not.toHaveTextContent("other")
  expect(server.untrustedProjects.has("/dev/other")).toBe(true)
})

test("the keyboard alone archives the session on screen, opens the archived list and restores it", async () => {
  const server = await mountWithSessions()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  await expect
    .element(openSessions().getByRole("tab", { name: /Second/ }))
    .toHaveAttribute("aria-selected", "true")

  await userEvent.keyboard(`{Shift>}{${mod}>}{Backspace}{/${mod}}{/Shift}`)
  await expect.element(openSessions().getByRole("tab")).toHaveLength(1)
  await vi.waitFor(() => expect(server.sessions.get("s2")?.archivedAt).not.toBeNull())

  await userEvent.keyboard(`{Shift>}{${mod}>}a{/${mod}}{/Shift}`)
  const archived = page.getByRole("navigation", { name: "Archived sessions" })
  await vi.waitFor(() => expect(document.activeElement?.textContent).toContain("Second"))
  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(server.sessions.get("s2")?.archivedAt).toBeNull())
  await expect.element(archived.getByText("No archived sessions in ivin.")).toBeVisible()

  await userEvent.keyboard("{Escape}")
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  await expect.element(page.getByText(/^Inactive sessions/)).toBeVisible()
})

test("a failed archive from the keyboard shows a notification, and its Retry archives again, with a second notification when that fails too", async () => {
  const server = await mountWithSessions()
  server.failNextCall("session.archive")
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  await userEvent.keyboard(`{${mod}>}\\{/${mod}}`)
  await expect.element(page.getByRole("complementary")).not.toBeInTheDocument()

  await userEvent.keyboard(`{Shift>}{${mod}>}{Backspace}{/${mod}}{/Shift}`)
  const notifications = page.getByRole("region", { name: "Notifications" })
  await expect.element(notifications.getByText("The session was not archived.")).toBeVisible()
  expect(server.sessions.get("s2")?.archivedAt).toBeNull()

  server.failNextCall("session.archive")
  await notifications.getByText("Retry").click()
  await expect.element(notifications.getByText("The session was not archived.")).toBeVisible()
  expect(server.sessions.get("s2")?.archivedAt).toBeNull()

  await notifications.getByText("Retry").click()
  await vi.waitFor(() => expect(server.sessions.get("s2")?.archivedAt).not.toBeNull())
  await expect
    .element(notifications.getByText("The session was not archived."))
    .not.toBeInTheDocument()
})

test("notifications stack and stay when the session view is replaced", async () => {
  const server = await mountWithSessions()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  await userEvent.keyboard(`{${mod}>}\\{/${mod}}`)
  const notifications = page.getByRole("region", { name: "Notifications" })
  const archiveFails = async () => {
    server.failNextCall("session.archive")
    await userEvent.keyboard(`{Shift>}{${mod}>}{Backspace}{/${mod}}{/Shift}`)
  }

  await archiveFails()
  await expect.element(notifications.getByText("The session was not archived.")).toBeVisible()
  await archiveFails()

  await expect.poll(() => document.querySelectorAll(".iv-notification").length).toBe(2)
})

test("a failed archive from the keyboard shows no notification while the session's row shows it", async () => {
  const server = await mountWithSessions()
  server.failNextCall("session.archive")
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)

  await userEvent.keyboard(`{Shift>}{${mod}>}{Backspace}{/${mod}}{/Shift}`)

  const row = page.getByTestId("session-item").filter({ hasText: "Second" })
  await expect.element(row.getByRole("alert")).toHaveTextContent("The session was not archived.")
  await expect
    .element(
      page
        .getByRole("region", { name: "Notifications" })
        .getByText("The session was not archived."),
    )
    .not.toBeInTheDocument()
})

const pickFromTabMenu = async (title: string, item: string) => {
  await openSessions()
    .getByRole("tab", { name: new RegExp(title) })
    .click({ button: "right" })
  await page.getByRole("menuitem", { name: item }).click()
}

test("with the sidebar closed, a failed archive from a tab's menu shows a notification, and its Retry archives again", async () => {
  const server = await mountWithSessions()
  server.failNextCall("session.archive")
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  await userEvent.keyboard(`{${mod}>}\\{/${mod}}`)
  await expect.element(page.getByRole("complementary")).not.toBeInTheDocument()

  await pickFromTabMenu("First", "Archive")
  const notifications = page.getByRole("region", { name: "Notifications" })
  await expect.element(notifications.getByText("The session was not archived.")).toBeVisible()
  expect(server.sessions.get("s1")?.archivedAt).toBeNull()

  await notifications.getByText("Retry").click()
  await vi.waitFor(() => expect(server.sessions.get("s1")?.archivedAt).not.toBeNull())
  await expect.element(openSessions().getByRole("tab")).toHaveLength(1)
})

test("with the sidebar closed, a failed confirmed delete from a tab's menu shows a notification, and its Retry asks again", async () => {
  const server = await mountWithSessions()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  await userEvent.keyboard(`{${mod}>}\\{/${mod}}`)
  await expect.element(page.getByRole("complementary")).not.toBeInTheDocument()

  server.failNextCall("session.delete")
  await pickFromTabMenu("First", "Delete…")
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Delete session" }).click()
  const notifications = page.getByRole("region", { name: "Notifications" })
  await expect.element(notifications.getByText("The session was not deleted.")).toBeVisible()
  expect(server.sessions.has("s1")).toBe(true)

  await notifications.getByText("Retry").click()
  await dialog.getByRole("button", { name: "Delete session" }).click()
  await vi.waitFor(() => expect(server.sessions.has("s1")).toBe(false))
})

test("with the sidebar open, a failed archive or delete from a tab's menu shows under the session's row and no notification", async () => {
  const server = await mountWithSessions()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  const row = page.getByTestId("session-item").filter({ hasText: "First" })
  const notifications = page.getByRole("region", { name: "Notifications" })

  server.failNextCall("session.archive")
  await pickFromTabMenu("First", "Archive")
  await expect.element(row.getByRole("alert")).toHaveTextContent("The session was not archived.")

  server.failNextCall("session.delete")
  await pickFromTabMenu("First", "Delete…")
  await page.getByRole("dialog").getByRole("button", { name: "Delete session" }).click()
  await expect.element(row.getByRole("alert")).toHaveTextContent("The session was not deleted.")
  await expect.element(notifications.getByText(/The session was not/)).not.toBeInTheDocument()
})

test("archiving a working session from its tab asks first, then stops it and closes the tab", async () => {
  const server = await mountWithSessions()
  server.setStatus("s1", "working")
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
  await expect
    .element(openSessions().getByRole("tab", { name: /First/ }).getByText("Working"))
    .toBeInTheDocument()

  await openSessions().getByRole("tab", { name: /First/ }).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Archive" }).click()
  const dialog = page.getByRole("dialog")
  await expect.element(dialog.getByText("Archive the session and stop its agent?")).toBeVisible()
  expect(server.sessions.get("s1")?.archivedAt).toBeNull()

  await dialog.getByRole("button", { name: "Stop and archive" }).click()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(1)
  expect(server.sessions.get("s1")?.archivedAt).not.toBeNull()
})

test("a failed archive from a session's menu says so under its row, shows no notification and keeps its tab", async () => {
  const server = await mountWithSessions()
  server.failNextCall("session.archive")
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)

  const row = page.getByTestId("session-item").filter({ hasText: "First" })
  await row.hover()
  await row.getByRole("button", { name: "Session actions" }).click()
  await page.getByRole("menuitem", { name: "Archive" }).click()

  await expect.element(row.getByRole("alert")).toHaveTextContent("The session was not archived.")
  await expect
    .element(
      page
        .getByRole("region", { name: "Notifications" })
        .getByText("The session was not archived."),
    )
    .not.toBeInTheDocument()
  await expect.element(openSessions().getByRole("tab")).toHaveLength(2)
})

test("a right click on a session's row opens its menu, which copies the session's id and its agent's", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()
  const server = await mountWithSessions()
  server.setProviderSessionId("s1", "claude-1")
  const row = page.getByTestId("session-item").filter({ hasText: "First" })

  await row.getByText("First").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Copy session ID" }).click()
  expect(writeText).toHaveBeenLastCalledWith("s1")

  await row.getByText("First").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Copy Claude session ID" }).click()
  expect(writeText).toHaveBeenLastCalledWith("claude-1")

  await page
    .getByTestId("session-item")
    .filter({ hasText: "Second" })
    .getByText("Second")
    .click({ button: "right" })
  await expect.element(page.getByRole("menuitem", { name: "Copy session ID" })).toBeVisible()
  await expect
    .element(page.getByRole("menuitem", { name: "Copy Claude session ID" }))
    .not.toBeInTheDocument()
})

test("a session ID that cannot be copied says so in a notification", async () => {
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"))
  await mountWithSessions()

  await page
    .getByTestId("session-item")
    .filter({ hasText: "First" })
    .getByText("First")
    .click({ button: "right" })
  await page.getByRole("menuitem", { name: "Copy session ID" }).click()

  await expect
    .element(
      page
        .getByRole("region", { name: "Notifications" })
        .getByText("The ID could not be copied to the clipboard."),
    )
    .toBeVisible()
})

test("Rename from a session row's right-click menu edits its title in place", async () => {
  const server = await mountWithSessions()

  await page
    .getByTestId("session-item")
    .filter({ hasText: "First" })
    .getByText("First")
    .click({ button: "right" })
  await page.getByRole("menuitem", { name: "Rename" }).click()
  const field = page.getByRole("textbox", { name: "Session title" })
  await expect.element(field).toHaveFocus()
  await field.fill("Renamed")
  await userEvent.keyboard("{Enter}")

  await expect.poll(() => server.sessions.get("s1")?.title).toBe("Renamed")
})

test("mod+shift+m in the composer opens the run options menu", async () => {
  await mountWithSessions()
  await expect.element(page.getByTestId("run-options")).toBeVisible()
  await page.getByRole("textbox", { name: "Message" }).click()
  await expect.element(page.getByRole("textbox", { name: "Message" })).toHaveFocus()
  await userEvent.keyboard(`{${mod}>}{Shift>}m{/Shift}{/${mod}}`)
  await expect.element(page.getByTestId("run-option-model-opus")).toBeVisible()
})
