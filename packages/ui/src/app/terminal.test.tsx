import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { FakeServer } from "../core/fake-server-client.ts"
import { makeShopServer, mountApp } from "./test-app.tsx"

// Drawn on the DOM, so the tests can read the rows.
vi.mock("@xterm/addon-webgl", () => ({
  WebglAddon: class {
    constructor() {
      throw new Error("no WebGL")
    }
  },
}))

const makeServer = () => {
  const server = makeShopServer()
  server.openTab("s1")
  return server
}

const mount = (server: FakeServer) => mountApp(server, { height: 800 })
const card = () => page.getByRole("region", { name: "Open files" })
const ready = async () => {
  await expect.element(page.getByTestId("composer-status")).toBeInTheDocument()
  // The plugin is active once its button is drawn.
  await expect
    .element(page.getByRole("button", { name: "Terminal", exact: true }).first())
    .toBeVisible()
  // A view opens only for a session of the project's list, which the sidebar shows.
  await expect
    .element(
      page.getByRole("region", { name: "Sessions" }).getByRole("button", { name: /Checkout flow/ }),
    )
    .toBeVisible()
}
const newTerminal = async () => {
  await ready()
  await userEvent.keyboard("{Control>}`{/Control}")
}
const typeInTerminal = (text: string) => userEvent.keyboard(text)
const idOf = (server: FakeServer, n: number) => server.terminals.list("s1")[n]!.id

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1400, 800)
})
afterEach(() => localStorage.clear())

test("the command opens a terminal for the session on screen as a sub-view, and a second one beside it", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await expect.element(card().getByRole("tab", { name: "zsh" })).toBeVisible()
  expect(server.terminals.list("s1")).toHaveLength(1)

  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(2))
  await expect.element(card().getByRole("tab", { name: "zsh" }).first()).toBeVisible()
  expect(card().getByRole("tab").elements()).toHaveLength(2)
})

test("what the user types reaches the terminal, and its output appears on the screen", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  const id = idOf(server, 0)
  server.terminals.output(id, "hello from the shell\r\n")
  await expect.element(card().getByText("hello from the shell")).toBeVisible()

  await vi.waitFor(() => expect(document.querySelector(".xterm-helper-textarea")).not.toBeNull())
  ;(document.querySelector(".xterm-helper-textarea") as HTMLElement).focus()
  await typeInTerminal("ls")
  await vi.waitFor(() =>
    expect(server.terminals.written.map((w) => w.data).join("")).toContain("ls"),
  )
})

const openBusy = async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  const id = idOf(server, 0)
  server.terminals.update(id, { busy: true, title: "vite" })
  await expect.element(card().getByRole("tab", { name: "vite" })).toBeVisible()
  await page.getByLabelText("Close vite").click({ force: true })
  await expect.element(page.getByText("Close the terminal and stop vite?")).toBeVisible()
  return { server, id }
}

test("closing a terminal that runs a process asks first, and Cancel keeps it", async () => {
  const { server } = await openBusy()
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect.element(page.getByText("Close the terminal and stop vite?")).not.toBeInTheDocument()
  expect(server.terminals.closed).toEqual([])
  await expect.element(card().getByRole("tab", { name: "vite" })).toBeVisible()
})

test("confirming closes the view and the terminal", async () => {
  const { server, id } = await openBusy()
  await page.getByRole("button", { name: "Stop and close" }).click()
  await vi.waitFor(() => expect(server.terminals.closed).toEqual([id]))
  await expect.element(card().getByRole("tab", { name: "vite" })).not.toBeInTheDocument()
})

test("an idle terminal closes at once", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  await expect.element(card().getByRole("tab", { name: "zsh" })).toBeVisible()
  await page.getByLabelText("Close zsh").click({ force: true })
  await vi.waitFor(() => expect(server.terminals.closed).toHaveLength(1))
  expect(page.getByText("The process running in it stops.").query()).toBeNull()
})

test("an exited shell shows its code and a button that starts a new one", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  const id = idOf(server, 0)
  server.terminals.update(id, { state: { _tag: "exited", code: 130 } })
  await expect.element(page.getByText("The shell exited with code 130.")).toBeVisible()
  await page.getByRole("button", { name: "Start a new shell" }).click()
  await vi.waitFor(() => expect(server.terminals.restarted).toEqual([id]))
  await expect.element(page.getByText("The shell exited with code 130.")).not.toBeInTheDocument()
})

test("a shell that cannot start says why", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  server.terminals.update(idOf(server, 0), { state: { _tag: "failed", shell: "/bin/nope" } })
  await expect.element(page.getByText(/\/bin\/nope could not start/)).toBeVisible()
})

test("a double click on the tab renames the terminal, and an empty name gives the process name back", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  const id = idOf(server, 0)
  await card().getByRole("tab", { name: "zsh" }).dblClick()
  const input = page.getByRole("textbox", { name: "Name of zsh" })
  await input.fill("dev server")
  await userEvent.keyboard("{Enter}")
  await expect.element(card().getByRole("tab", { name: "dev server" })).toBeVisible()
  expect(server.terminals.renames).toEqual([{ terminalId: id, title: "dev server" }])

  await card().getByRole("tab", { name: "dev server" }).dblClick()
  await page.getByRole("textbox", { name: "Name of dev server" }).fill("")
  await userEvent.keyboard("{Enter}")
  await expect.element(card().getByRole("tab", { name: "zsh" })).toBeVisible()
  expect(server.terminals.renames.at(-1)).toEqual({ terminalId: id, title: null })
})

test("a terminal that cannot open says so and opens no view", async () => {
  const server = makeServer()
  server.terminals.failOpenWith = "WorkingFolderDeleted"
  await mount(server)
  await newTerminal()
  await expect.element(page.getByText(/working folder was deleted/).first()).toBeVisible()
  expect(card().query()).toBeNull()
})

test("find opens on the find key while the terminal has the focus, and Escape closes it", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  server.terminals.output(idOf(server, 0), "needle in a haystack\r\n")
  await expect.element(card().getByText("needle in a haystack")).toBeVisible()
  await vi.waitFor(() => expect(document.querySelector(".xterm-helper-textarea")).not.toBeNull())
  ;(document.querySelector(".xterm-helper-textarea") as HTMLElement).focus()
  // Ctrl+Shift+F finds on every platform; a plain Ctrl+F belongs to the shell where `mod` is Ctrl.
  await userEvent.keyboard("{Control>}{Shift>}f{/Shift}{/Control}")
  const field = page.getByRole("textbox", { name: "Find in terminal" })
  await expect.element(field).toBeVisible()
  await field.fill("needle")
  await expect.element(page.getByText("1 of 1")).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(field).not.toBeInTheDocument()
})

test("the terminal button of the chat's right column opens a terminal for the session, and stays with one open", async () => {
  const server = makeServer()
  await mount(server)
  await ready()
  await page
    .getByRole("toolbar", { name: "Session actions" })
    .getByRole("button", { name: "Terminal", exact: true })
    .click()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  expect(server.terminals.list("s1")[0]!.sessionId).toBe("s1")
  await expect.element(card().getByRole("tab", { name: "zsh" })).toBeVisible()
  await expect
    .element(
      page
        .getByRole("toolbar", { name: "Session actions" })
        .getByRole("button", { name: "Terminal", exact: true }),
    )
    .toBeVisible()
})

test("the plus menu of the sub-view row lists Terminal and opens one", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await expect.element(card().getByRole("tab", { name: "zsh" })).toBeVisible()
  await card().getByRole("button", { name: "Open a view" }).click()
  await page.getByRole("menuitem", { name: /Terminal/ }).click()
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(2))
})

test("a terminal that is gone says so, and Close closes its view", async () => {
  const server = makeServer()
  await mount(server)
  await newTerminal()
  await expect.element(card().getByRole("tab", { name: "zsh" })).toBeVisible()
  server.terminals.remove(idOf(server, 0))
  await expect.element(page.getByText("This terminal was closed.")).toBeVisible()
  await page.getByRole("button", { name: "Close", exact: true }).click()
  await expect.element(card().getByRole("tab", { name: "zsh" })).not.toBeInTheDocument()
})
