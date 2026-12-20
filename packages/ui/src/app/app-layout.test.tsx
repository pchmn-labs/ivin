import { defaultSettings } from "@ivin/contracts/setting"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { firePointer } from "../core/components/drag-reorder/test-pointer.ts"
import { mac, mod, mountWithSessions, openSessions } from "./app-test-helpers.tsx"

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
