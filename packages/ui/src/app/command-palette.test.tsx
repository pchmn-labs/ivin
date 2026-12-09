import { RegistryProvider } from "@effect/atom-react"
import { defineUi } from "@ivin/plugin-api/ui"
import { DateTime } from "effect"
import { beforeEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer, type FakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { makeTestSession } from "../core/test-session.ts"
import { App } from "./app.tsx"
import { fileView, folder, seedSubViews } from "./test-app.tsx"

const project = "/dev/shop"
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

const makeServer = () => {
  const server = makeFakeServer({
    project: { path: project, name: "shop", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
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

const mount = async (server: FakeServer) => {
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <App plugins={[...builtinPlugins, demo]} />
    </RegistryProvider>,
  )
  // The session's composer takes the focus once it loads; its run options show then.
  await expect.element(page.getByTestId("run-options")).toBeVisible()
}

const composer = () => page.getByRole("textbox", { name: "Message" })
const palette = () => page.getByRole("combobox", { name: "Command palette" })
const goTo = () => page.getByRole("combobox", { name: "Go to session" })
const option = (name: string | RegExp) => page.getByRole("option", { name })
const options = () =>
  [...document.querySelectorAll('[role="option"]')].map((row) => row.textContent ?? "")
const captions = () =>
  [...document.querySelectorAll(".iv-quick-pick__caption")].map((row) => row.textContent ?? "")
const pickTyped = async (text: string, row: RegExp) => {
  await userEvent.keyboard(text)
  await expect.element(option(row)).toHaveAttribute("aria-selected", "true")
  await userEvent.keyboard("{Enter}")
}
const placeholder = (text: string) => expect.element(palette()).toHaveAttribute("placeholder", text)
const openPalette = async () => {
  await userEvent.keyboard(`{${mod}>}{Shift>}p{/Shift}{/${mod}}`)
  await expect.element(palette()).toHaveFocus()
}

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
  await expect.element(palette()).not.toBeInTheDocument()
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
  await palette().fill("tree")
  await expect.element(page.getByText("No command matches “tree”.")).toBeVisible()
  await expect.poll(() => options().some((row) => /tree/i.test(row))).toBe(false)
})

test("a command runs from the palette, then shows under Recently used and in its group", async () => {
  await mount(makeServer())
  await composer().click()
  await openPalette()
  await pickTyped("shown demo", /Shown demo/)

  await expect.element(palette()).not.toBeInTheDocument()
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
  await expect.element(palette()).toHaveValue("")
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
  await expect.element(palette()).not.toBeInTheDocument()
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

test("mod+k lists the project's sessions that are not archived, most recently active first, and opens the one picked", async () => {
  await mount(makeServer())
  await composer().click()
  await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
  await expect.element(goTo()).toHaveFocus()

  const titles = () => options().map((row) => row.replace(/^Idle/, ""))
  await expect.poll(titles).toEqual(["Fix the cart", "Write the docs", "Checkout flow"])
  await pickTyped("docs", /Write the docs/)
  await expect
    .element(
      page.getByRole("tablist", { name: "Open tabs" }).getByRole("tab", { name: /Write the docs/ }),
    )
    .toHaveAttribute("aria-selected", "true")
})

test("Escape closes Go to session and gives the focus back", async () => {
  await mount(makeServer())
  await composer().click()
  await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
  await expect.element(goTo()).toHaveFocus()
  await userEvent.keyboard("zz")
  await expect.element(page.getByText("No session matches “zz”.")).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(goTo()).not.toBeInTheDocument()
  await expect.element(composer()).toHaveFocus()
})
