import { RegistryProvider } from "@effect/atom-react"
import { defineUi } from "@ivin/plugin-api/ui"
import { DateTime } from "effect"
import { beforeEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import type { FakeServer } from "../core/fake-server/types.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { selectBuiltinPlugins } from "../core/test-builtin-plugins.ts"
import { makeTestSession } from "../core/test-session.ts"
import { App } from "./app.tsx"
import { fileView, folder, seedSubViews } from "./test-app.tsx"

const palettePlugins = selectBuiltinPlugins(
  "approvals",
  "browser",
  "changes",
  "composer",
  "files",
  "github",
  "messages",
  "questions",
  "sessions",
  "tool-calls",
  "working",
)

const project = "/dev/shop"
const other = "/dev/other"
const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

const ran: Array<string> = []
const demo = {
  manifest: { id: "demo", name: "Demo" },
  activate: defineUi((ctx) => {
    ctx.commands.register("demo.shown", { title: "Shown demo", run: () => ran.push("shown") })
    ctx.commands.register("demo.hidden", {
      title: "Hidden demo",
      run: () => undefined,
      hideInPalette: true,
    })
    ctx.commands.register("demo.unhandled", { title: "Unhandled demo" })
  }),
}

const seedShopSessions = (server: FakeServer) => {
  for (const [id, title, at, archived] of [
    ["s1", "Checkout flow", 1000, false],
    ["s2", "Fix the cart", 3000, false],
    ["s3", "Old idea", 4000, true],
    ["s4", "Write the docs", 2000, false],
  ] as const) {
    server.sessions.set(
      id,
      makeTestSession({
        id,
        title,
        projectPath: project,
        workingFolder: project,
        lastActivityAt: DateTime.makeUnsafe(at),
        archivedAt: archived ? DateTime.makeUnsafe(at) : null,
      }),
    )
  }
  server.folders.set(project, folder("main.ts"))
  server.files.set(`${project}/main.ts`, { kind: "text", text: "const a = 1" })
  server.openTab("s1")
  return server
}

const makeServer = () =>
  seedShopSessions(
    makeFakeServer({
      project: { path: project, name: "shop", lastOpenedAt: DateTime.makeUnsafe(0) },
    }),
  )

const addOtherProject = (server: FakeServer) => {
  server.sessions.set(
    "o1",
    makeTestSession({
      id: "o1",
      title: "Other work",
      projectPath: other,
      workingFolder: other,
      lastActivityAt: DateTime.makeUnsafe(5000),
    }),
  )
  server.openProject(other)
  server.openProject(project)
  return server
}

const mount = async (server: FakeServer) => {
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <App plugins={[...palettePlugins, demo]} />
    </RegistryProvider>,
  )
  // The session's composer takes the focus once it loads; its run options show then.
  await expect.element(page.getByTestId("run-options")).toBeVisible()
}

const composer = () => page.getByRole("textbox", { name: "Message" })
const field = () => page.getByRole("combobox", { name: "Search sessions and commands" })
const option = (name: string | RegExp) => page.getByRole("option", { name })
const options = () =>
  [...document.querySelectorAll('[role="option"]')].map((row) => row.textContent ?? "")
const captions = () =>
  [...document.querySelectorAll(".iv-quick-pick__caption")].map((row) => row.textContent ?? "")
const chips = () =>
  [...document.querySelectorAll(".iv-command-palette__chip")].map((chip) => chip.textContent ?? "")
const pickTyped = async (text: string, row: RegExp) => {
  await userEvent.keyboard(text)
  await expect.element(option(row)).toHaveAttribute("aria-selected", "true")
  await userEvent.keyboard("{Enter}")
}
const placeholder = (text: string) => expect.element(field()).toHaveAttribute("placeholder", text)
const openPalette = async () => {
  await userEvent.keyboard(`{${mod}>}{Shift>}p{/Shift}{/${mod}}`)
  await expect.element(field()).toHaveFocus()
}
const openSessions = async () => {
  await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
  await expect.element(field()).toHaveFocus()
}
const rowTitles = () =>
  options().map((row) => row.replace(/^Idle/, "").replace(/(now|\d+ (min|h|d))$/, ""))

beforeEach(async () => {
  ran.length = 0
  localStorage.clear()
  await page.viewport(1400, 800)
})

test("from the composer, the palette lists the Composer group first and Escape gives the focus back", async () => {
  await mount(makeServer())
  await composer().click()
  await openPalette()

  expect(captions()[0]).toBe("Composerwhere the focus was")
  await userEvent.keyboard("{Escape}")
  await expect.element(field()).not.toBeInTheDocument()
  await expect.element(composer()).toHaveFocus()
})

test("mod+alt+p in the composer opens the permission mode menu", async () => {
  await mount(makeServer())
  await composer().click()
  await userEvent.keyboard(`{${mod}>}{Alt>}p{/Alt}{/${mod}}`)
  await expect.element(page.getByTestId("run-option-permissionMode-plan")).toBeVisible()
})

test("the palette lists only the commands that can run and are not hidden; a plugin's shows its name", async () => {
  await mount(makeServer())
  await composer().click()
  await openPalette()

  await userEvent.keyboard("demo")
  await expect
    .element(
      option(/Shown demo/)
        .getByText("Demo")
        .first(),
    )
    .toBeVisible()
  expect(options().some((row) => row.includes("Hidden demo"))).toBe(false)
  expect(options().some((row) => row.includes("Unhandled demo"))).toBe(false)
  await field().fill("the tree")
  await expect.element(page.getByText("No command matches “the tree”.")).toBeVisible()
  await expect.poll(() => options().some((row) => /the tree/i.test(row))).toBe(false)
})

test("a command runs from the palette, then shows under Recently used and in its group", async () => {
  await mount(makeServer())
  await composer().click()
  await openPalette()
  await pickTyped("shown demo", /Shown demo/)

  await expect.element(field()).not.toBeInTheDocument()
  expect(ran).toEqual(["shown"])
  await expect.element(composer()).toHaveFocus()
  await openPalette()
  expect(captions()[0]).toBe("Recently used")
  expect(options()[0]).toContain("Shown demo")
  expect(options().filter((row) => row.includes("Shown demo"))).toHaveLength(2)
})

test("Choose the model lists its choices with the current one checked; Escape goes back, and a pick changes the model", async () => {
  const server = makeServer()
  await mount(server)
  await composer().click()
  await openPalette()
  await pickTyped("choose the model", /Choose the model/)

  await placeholder("Pick a model")
  await expect.element(option(/Sonnet 5\.5/)).toHaveAttribute("aria-selected", "true")
  await expect.element(option(/Sonnet 5\.5/).getByRole("img", { name: "Current" })).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(option(/Choose the model/)).toHaveAttribute("aria-selected", "true")
  await expect.element(field()).toHaveValue("")
  await userEvent.keyboard("{Enter}")
  await placeholder("Pick a model")
  await pickTyped("opus 5", /Opus 5\.5/)

  await expect.poll(() => server.sessions.get("s1")?.model).toBe("opus")
  await expect.element(composer()).toHaveFocus()
  await openPalette()
  await pickTyped("choose the model", /Choose the model/)
  await placeholder("Pick a model")
  await userEvent.keyboard("{Escape}")
  await placeholder("Run a command")
  await userEvent.keyboard("{Escape}")
  await expect.element(field()).not.toBeInTheDocument()
})

test("a command bound to the editor runs on the view that had the focus, which gets it back", async () => {
  const server = makeServer()
  seedSubViews(server, [fileView("main.ts")])
  await mount(server)
  const code = page.getByRole("textbox", { name: "main.ts" })
  await code.click()
  await openPalette()
  expect(captions()[0]).toBe("Editorwhere the focus was")
  await pickTyped("comment or uncomment the line", /Comment or uncomment the line/)

  await expect.element(code).toHaveTextContent("// const a = 1")
  await expect.element(code).toHaveFocus()
})

test("⇧⌘P opens on Commands, and Backspace widens it to sessions and commands", async () => {
  await mount(makeServer())
  await composer().click()
  await openPalette()

  expect(chips()).toEqual(["Commands"])
  await placeholder("Run a command")
  expect(options().some((row) => row.includes("Open settings"))).toBe(true)
  expect(options().some((row) => row.includes("Open the command palette"))).toBe(false)

  await userEvent.keyboard("{Backspace}")
  expect(chips()).toEqual([])
  expect(captions()[0]).toBe("Recent sessions")
  expect(options()[0]).toContain("Checkout flow")
})

test("⌘K opens with Sessions and the selected project, and Backspace widens it one chip at a time", async () => {
  await mount(addOtherProject(makeServer()))
  await composer().click()
  await openSessions()

  expect(chips()).toEqual(["Sessions", "shop"])
  await placeholder("Go to a session")
  await expect.poll(rowTitles).toEqual(["Checkout flow", "Fix the cart", "Write the docs"])

  await userEvent.keyboard("{Backspace}")
  expect(chips()).toEqual(["Sessions"])
  await expect
    .poll(rowTitles)
    .toEqual(["Checkout flow", "Other work", "Fix the cart", "Write the docs"])

  await userEvent.keyboard("{Backspace}")
  expect(chips()).toEqual([])
  await placeholder("Search sessions and commands")
  expect(captions()[0]).toBe("Recent sessions")
  expect(options()[0]).toContain("Checkout flow")
  expect(options().some((row) => row.includes("Open settings"))).toBe(true)
})

test("picking a session of another project selects that project and opens its tab", async () => {
  await mount(addOtherProject(makeServer()))
  await composer().click()
  await openSessions()
  await userEvent.keyboard("{Backspace}")
  await expect.element(option(/Other work/)).toBeVisible()
  await pickTyped("other", /Other work/)

  await expect.element(field()).not.toBeInTheDocument()
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("other")
  await expect
    .element(
      page.getByRole("tablist", { name: "Open tabs" }).getByRole("tab", { name: /Other work/ }),
    )
    .toHaveAttribute("aria-selected", "true")
})

test("typing > first sets Commands and strips it from the query", async () => {
  await mount(makeServer())
  await composer().click()
  await openSessions()
  expect(chips()).toEqual(["Sessions", "shop"])

  await userEvent.keyboard(">")
  expect(chips()).toEqual(["Commands"])
  await placeholder("Run a command")
  await expect.element(field()).toHaveValue("")
  await userEvent.keyboard("open settings")
  await expect.element(option(/Open settings/)).toHaveAttribute("aria-selected", "true")
})

test("a query with no chip groups sessions first, then commands, each with its best few matches", async () => {
  const server = makeServer()
  for (let index = 0; index < 7; index++)
    server.sessions.set(
      `n${index}`,
      makeTestSession({
        id: `n${index}`,
        title: `Session note ${index}`,
        projectPath: project,
        workingFolder: project,
        lastActivityAt: DateTime.makeUnsafe(6000 + index),
      }),
    )
  await mount(server)
  await composer().click()
  await openSessions()
  await userEvent.keyboard("{Backspace}{Backspace}")
  await userEvent.keyboard("session")

  const sessionGroup = page.getByRole("group", { name: "Sessions" })
  const commandGroup = page.getByRole("group", { name: "Commands" })
  await expect.element(sessionGroup.getByRole("option")).toHaveLength(5)
  await expect.poll(() => commandGroup.getByRole("option").elements().length).toBeGreaterThan(0)
  expect(commandGroup.getByRole("option").elements().length).toBeLessThanOrEqual(5)
  expect(
    sessionGroup
      .getByRole("option")
      .elements()
      .some((row) => row.querySelector("mark")),
  ).toBe(true)
})

test("a project whose sessions failed shows its error with Retry while the rest stay searchable", async () => {
  const server = addOtherProject(makeServer())
  server.failSessionsOf(other)
  await mount(server)
  await composer().click()
  await openSessions()
  await userEvent.keyboard("{Backspace}")

  await expect
    .element(page.getByRole("alert").getByText(/The sessions of other could not be listed\./))
    .toBeVisible()
  await expect.poll(rowTitles).toEqual(["Checkout flow", "Fix the cart", "Write the docs"])
  await pickTyped("cart", /Fix the cart/)
  await expect.element(field()).not.toBeInTheDocument()

  await openSessions()
  await userEvent.keyboard("{Backspace}")
  await expect.element(page.getByRole("alert")).toBeVisible()
  server.recoverSessionsOf(other)
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(field()).toHaveFocus()
  await expect.element(option(/Other work/)).toBeVisible()
})

test("the foot switches between Open and Run, and Runs on shows while a command is highlighted", async () => {
  await mount(makeServer())
  await composer().click()
  await openSessions()
  await userEvent.keyboard("{Backspace}{Backspace}")
  await expect.element(option(/Checkout flow/)).toHaveAttribute("aria-selected", "true")
  await expect.element(page.getByText("Open", { exact: true })).toBeVisible()
  expect(page.getByText(/Runs on/).query()).toBeNull()

  await userEvent.keyboard("{ArrowDown}")
  await expect.element(page.getByText("Run", { exact: true })).toBeVisible()
  await expect.element(page.getByText(/Runs on/)).toBeVisible()
  expect(document.querySelector(".iv-command-palette__session")?.textContent).toBe("Checkout flow")

  await userEvent.keyboard("{ArrowUp}")
  await expect.element(page.getByText("Open", { exact: true })).toBeVisible()
  expect(page.getByText(/Runs on/).query()).toBeNull()
})

test("picking Go to session from the palette switches it to the project's sessions without closing", async () => {
  await mount(makeServer())
  await composer().click()
  await openPalette()
  await pickTyped("go to session", /Go to session/)

  await expect.element(field()).toHaveFocus()
  expect(chips()).toEqual(["Sessions", "shop"])
  await expect.poll(rowTitles).toEqual(["Checkout flow", "Fix the cart", "Write the docs"])
})

test("a session update keeps the highlighted row", async () => {
  const server = makeServer()
  await mount(server)
  await composer().click()
  await openSessions()
  await userEvent.keyboard("{ArrowDown}")
  await expect.element(option(/Fix the cart/)).toHaveAttribute("aria-selected", "true")

  server.setStatus("s2", "working")
  await expect.element(option(/Fix the cart/)).toHaveAttribute("aria-selected", "true")
})

test("mod+k lists the project's sessions that are not archived, open tabs first then most recently active, and opens the one picked", async () => {
  await mount(makeServer())
  await composer().click()
  await openSessions()

  await expect.poll(rowTitles).toEqual(["Checkout flow", "Fix the cart", "Write the docs"])
  await pickTyped("docs", /Write the docs/)
  await expect
    .element(
      page.getByRole("tablist", { name: "Open tabs" }).getByRole("tab", { name: /Write the docs/ }),
    )
    .toHaveAttribute("aria-selected", "true")
})

test("a project whose sessions failed shows its error alone, without an empty-list message", async () => {
  const server = makeFakeServer({
    project: { path: project, name: "shop", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.failSessionsOf(project)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <App plugins={[...palettePlugins, demo]} />
    </RegistryProvider>,
  )
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("shop")
  await openSessions()
  await expect
    .element(page.getByRole("alert").getByText(/The sessions of shop could not be listed\./))
    .toBeVisible()
  expect(page.getByText("No session in this project yet.").query()).toBeNull()
  await userEvent.keyboard("zz")
  expect(page.getByText(/No session matches/).query()).toBeNull()
})

test("sessions still listing shows while a project's list has not answered", async () => {
  const server = makeFakeServer({
    project: { path: other, name: "other", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.openProject(project)
  seedShopSessions(server)
  const held = server.holdNextCall("session.list")
  await mount(server)
  await composer().click()
  await openSessions()
  await userEvent.keyboard("{Backspace}")

  await expect.element(page.getByText("Listing sessions…")).toBeVisible()
  await expect.element(option(/Fix the cart/)).toBeVisible()
  held.release()
  await expect.poll(() => page.getByText("Listing sessions…").query()).toBeNull()
})

test("hundreds of sessions list and search, including a long title", async () => {
  const server = makeServer()
  const longTitle =
    "A session whose title is long enough to run past the row on narrow windows and keep going"
  for (let index = 0; index < 200; index++)
    server.sessions.set(
      `s-${index}`,
      makeTestSession({
        id: `s-${index}`,
        title: `Session ${index}`,
        projectPath: project,
        workingFolder: project,
        lastActivityAt: DateTime.makeUnsafe(10_000 + index),
      }),
    )
  server.sessions.set(
    "long",
    makeTestSession({
      id: "long",
      title: longTitle,
      projectPath: project,
      workingFolder: project,
      lastActivityAt: DateTime.makeUnsafe(20_000),
    }),
  )
  await mount(server)
  await composer().click()
  await openSessions()

  await expect.poll(() => options().length).toBe(204)
  await expect.element(option(new RegExp(longTitle)).first()).toBeVisible()
  await pickTyped("long enough", new RegExp(longTitle))
  await expect
    .element(
      page
        .getByRole("tablist", { name: "Open tabs" })
        .getByRole("tab", { name: new RegExp(longTitle) }),
    )
    .toHaveAttribute("aria-selected", "true")
})

test("Escape closes the palette and gives the focus back", async () => {
  await mount(makeServer())
  await composer().click()
  await openSessions()
  await userEvent.keyboard("zz")
  await expect.element(page.getByText("No session matches “zz”.")).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(field()).not.toBeInTheDocument()
  await expect.element(composer()).toHaveFocus()
})
