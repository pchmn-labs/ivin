import { RegistryProvider } from "@effect/atom-react"
import type { FolderEntry } from "@ivin/contracts/file"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { SidebarTabs } from "../../../app/sidebar-tabs.tsx"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { SessionView } from "./session-view.tsx"

const project = "/work/ivin"
const entry = (name: string, kind: FolderEntry["kind"]): FolderEntry => ({
  name,
  kind,
  ignored: false,
})

const field = () => page.getByRole("textbox", { name: "Message" })
const fieldText = () => (field().element() as HTMLElement).innerText
const sheet = () => page.getByTestId("completion-sheet")
const options = () => page.getByRole("option")
const optionNames = () =>
  options()
    .elements()
    .map((option) => option.querySelector(".iv-completion-sheet__label")?.textContent)

const mount = async (
  beforeRender: (server: ReturnType<typeof makeFakeServer>) => void = () => {},
) => {
  const server = makeFakeServer()
  server.agentCommands = []
  server.folders.set(project, [
    entry("packages", "folder"),
    entry("apps", "folder"),
    entry("README.md", "file"),
  ])
  server.folders.set(`${project}/packages`, [entry("ui", "folder"), entry("component.ts", "file")])
  server.folders.set(`${project}/packages/ui`, [entry("index.html", "file")])
  server.folders.set(`${project}/apps`, [entry("main.ts", "file")])
  beforeRender(server)
  server.openProject(project)
  server.sessions.set(
    "s1",
    makeTestSession({ id: "s1", title: "Mention", projectPath: project, workingFolder: project }),
  )
  server.openTab("s1")
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={builtinPlugins}>
        <SidebarTabs />
        <SessionView projectPath={project} sessionId="s1" />
      </PluginsProvider>
    </RegistryProvider>,
  )
  await field().click()
  return server
}

test("@ lists the top level, folders first, and letters narrow the files and folders", async () => {
  await mount()
  await userEvent.keyboard("@")
  await expect.poll(optionNames).toEqual(["apps/", "packages/", "README.md"])

  await userEvent.keyboard("comp")
  await expect.poll(optionNames).toEqual(["component.ts"])
  await expect.element(options().first().getByText("packages")).toBeVisible()
})

test("picking a folder keeps the menu open on its content; picking a file puts its path in the draft", async () => {
  await mount()
  await userEvent.keyboard("@")
  await expect.poll(optionNames).toHaveLength(3)
  await userEvent.keyboard("{ArrowDown}{Enter}")
  await expect.poll(fieldText).toBe("@packages/")
  await expect.poll(optionNames).toEqual(["ui/", "component.ts"])

  await userEvent.keyboard("{Enter}")
  await expect.poll(fieldText).toBe("@packages/ui/")
  await expect.poll(optionNames).toEqual(["index.html"])

  await userEvent.keyboard("{Tab}")
  await expect.poll(fieldText).toBe("@packages/ui/index.html ")
  await expect.element(sheet()).not.toBeInTheDocument()
  await expect.element(field()).toHaveFocus()
})

test("Escape closes the menu and keeps the text, with the focus in the field", async () => {
  const server = await mount()
  await userEvent.keyboard("@pack")
  await expect.poll(optionNames).toContain("packages/")
  await userEvent.keyboard("{Escape}")
  await expect.element(sheet()).not.toBeInTheDocument()
  await expect.poll(fieldText).toBe("@pack")
  await expect.element(field()).toHaveFocus()
  expect(server.sentMessages).toEqual([])
})

test("an email address, or an @ in the middle of a word, opens nothing", async () => {
  await mount()
  await userEvent.keyboard("me@example.com")
  await expect.element(field()).toHaveTextContent("me@example.com")
  await expect.element(sheet()).not.toBeInTheDocument()
})

test("an @ after a space opens the menu", async () => {
  await mount()
  await userEvent.keyboard("read @READ")
  await expect.poll(optionNames).toEqual(["README.md"])
})

test("while the files list the menu says so, then shows them", async () => {
  let call: { release: () => void } | undefined
  await mount((server) => {
    call = server.holdNextCall("file.listFiles")
  })
  await userEvent.keyboard("@")
  await expect.element(sheet().getByText("Listing files…")).toBeVisible()

  call?.release()
  await expect.poll(optionNames).toEqual(["apps/", "packages/", "README.md"])
})

test("no match says so, and Enter sends the message as typed", async () => {
  const server = await mount()
  await userEvent.keyboard("@zzz")
  await expect
    .element(
      sheet().getByText("No file or folder matches “@zzz”. Enter sends the message as typed."),
    )
    .toBeVisible()

  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(server.sentMessages.map((m) => m.text)).toEqual(["@zzz"]))
})

test("a list that fails says so with Retry, and the field still sends", async () => {
  const server = await mount()
  server.failCalls("file.listFiles")
  await userEvent.keyboard("@")
  const alert = sheet().getByRole("alert")
  await expect.element(alert.getByText(/The files could not be listed/)).toBeVisible()

  server.recoverCalls("file.listFiles")
  await alert.getByRole("button", { name: "Retry" }).click()
  await expect.poll(optionNames).toEqual(["apps/", "packages/", "README.md"])
})

test("a working folder with more files than the limit says the list is cut", async () => {
  await mount((server) => {
    server.truncatedListing = true
  })
  await userEvent.keyboard("@")
  await expect.element(sheet().getByText(/Only the first 4 files are listed/)).toBeVisible()
})
