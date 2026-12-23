import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { mod, mountWithSessions, openSessions } from "./app-test-helpers.tsx"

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
  await expect.element(page.getByText(/^Closed sessions/)).toBeVisible()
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

test("the session menu and a key the user gave the command each open a child of the session on screen, its composer focused", async () => {
  const server = await mountWithSessions()
  server.setUserKeybindings({
    keybindings: [{ key: "mod+j", command: "session.newChild", when: null }],
    problem: null,
  })
  await openSessions().getByRole("tab", { name: /First/ }).click()
  await page.getByRole("button", { name: "Session menu" }).click()
  await page.getByRole("menuitem", { name: "New child session" }).click()
  const sheet = page.getByTestId("composer-child")
  await expect.element(sheet.getByText("Child session of “First”")).toBeVisible()
  await expect.element(page.getByRole("textbox", { name: "Message" })).toHaveFocus()

  await openSessions()
    .getByRole("tab", { name: /Second/ })
    .click()
  await expect.element(sheet).not.toBeInTheDocument()
  await userEvent.keyboard(`{${mod}>}j{/${mod}}`)
  await expect.element(sheet.getByText("Child session of “Second”")).toBeVisible()
  expect([...server.sessions.values()].slice(2).map((s) => s.parentSessionId)).toEqual(["s1", "s2"])
})

test("a child session that was not created shows why, and Retry creates it under the same parent", async () => {
  const server = await mountWithSessions()
  server.failNextCall("session.create")
  await openSessions().getByRole("tab", { name: /First/ }).click()
  await page.getByRole("button", { name: "Session menu" }).click()
  await page.getByRole("menuitem", { name: "New child session" }).click()
  await page.getByRole("alert").getByRole("button", { name: "Retry" }).click()
  await expect
    .element(page.getByTestId("composer-child").getByText("Child session of “First”"))
    .toBeVisible()
})
