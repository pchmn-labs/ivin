import { RegistryProvider } from "@effect/atom-react"
import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { ServerClient, serverClientLayerAtom } from "../../../core/server-client.ts"
import { AppState, untilKeybindings } from "../../../core/test-app-state.tsx"
import { FileView } from "./file-view.tsx"

const mount = async (text: string, path = "a.txt", server = makeFakeServer()) => {
  server.openProject("/p")
  const session = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* ServerClient)["session.create"]({ projectPath: "/p" })
    }).pipe(Effect.provide(server.layer)),
  )
  const file = `${session.workingFolder}/${path}`
  server.files.set(file, { kind: "text", text })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <AppState />
      <div style={{ display: "flex", height: 300 }}>
        <FileView sessionId={session.id} workingFolder={session.workingFolder} path={path} />
      </div>
    </RegistryProvider>,
  )
  const changeOnDisk = (next: string, paths = ["a.txt"]) => {
    server.files.set(file, { kind: "text", text: next })
    server.changeOnDisk(session.workingFolder, paths)
  }
  return { server, changeOnDisk }
}

test("an open file with no edits shows what the agent wrote, and the cursor stays on its line", async () => {
  const { server, changeOnDisk } = await mount("one\ntwo\nthree\nfour")
  await vi.waitFor(() => expect(server.callsOf("file.watch")).toBe(1))
  await page.getByText("two").click()

  changeOnDisk("zero\none\ntwo\nthree\nfour")

  await expect.element(page.getByText("zero")).toBeVisible()
  expect(document.querySelector(".cm-activeLine")?.textContent).toBe("two")
})

test("an open file with unsaved edits shows the changed-on-disk bar without a tab switch", async () => {
  const { changeOnDisk } = await mount("one")
  await page.getByText("one").click()
  await userEvent.keyboard("x")

  changeOnDisk("agent")

  await expect
    .element(
      page.getByRole("alert").getByText("a.txt changed on disk while you had unsaved edits."),
    )
    .toBeVisible()
})

test("a change to another file does not read the open one again", async () => {
  const { server, changeOnDisk } = await mount("one")
  await vi.waitFor(() => expect(server.callsOf("file.watch")).toBe(1))
  await expect.element(page.getByText("one")).toBeVisible()

  changeOnDisk("other", ["b.txt"])
  changeOnDisk("again")

  await expect.element(page.getByText("again")).toBeVisible()
  expect(server.callsOf("file.readFile")).toBe(2)
})

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
const shown = () => [...document.querySelectorAll(".cm-line")].map((line) => line.textContent)

// userEvent types the key the US layout gives, so another layout's report is built by hand.
const dispatchKey = (key: string, code: string, shiftKey: boolean) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code,
      shiftKey,
      metaKey: mod === "Meta",
      ctrlKey: mod === "Control",
      bubbles: true,
      cancelable: true,
    }),
  )

test.each([
  ["Mod+/", () => userEvent.keyboard(`{${mod}>}/{/${mod}}`)],
  ["Mod+Shift+: on a French Mac keyboard", () => dispatchKey(":", "Period", true)],
])("%s comments the line out in the file's language", async (_, press) => {
  await mount("const a = 1", "a.ts")
  await expect.element(page.getByText("const")).toHaveClass("iv-syntax-keyword")
  await page.getByText("const").click()
  await press()
  await expect.poll(shown).toEqual(["// const a = 1"])
})

test("Alt+Down moves the line down", async () => {
  await mount("alpha\nbeta\ngamma")
  await page.getByText("beta").click()
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")
  await expect.poll(shown).toEqual(["alpha", "gamma", "beta"])
})

test("Ctrl+G goes to a line", async () => {
  await mount(Array.from({ length: 500 }, (_, i) => `line ${i + 1}`).join("\n"))
  await page.getByText("line 1", { exact: true }).click()
  await userEvent.keyboard("{Control>}g{/Control}")
  await page.getByRole("textbox", { name: /Go to line/ }).fill("400")
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByText("line 400", { exact: true })).toBeInViewport()
})

test("a key bound to an editing command in keybindings.json works without a reload", async () => {
  const { server } = await mount("alpha\nbeta")
  await page.getByText("alpha").click()
  server.setUserKeybindings({
    keybindings: [{ key: "mod+shift+;", command: "editor.moveLineDown", when: "editor" }],
    problem: null,
  })
  // Pressed until the new keybinding arrives; the line stops at the end.
  await vi.waitFor(() => {
    dispatchKey(";", "Semicolon", true)
    expect(shown()).toEqual(["beta", "alpha"])
  })
})

test("an editing key removed in keybindings.json does nothing in the code view", async () => {
  const server = makeFakeServer()
  server.setUserKeybindings({
    keybindings: [{ key: "mod+d", command: "-editor.selectNextOccurrence", when: "editor" }],
    problem: null,
  })
  await mount("foo foo", "a.txt", server)
  // Until keybindings.json arrives, which nothing on screen shows, the default keys apply.
  await untilKeybindings((commands) =>
    expect(commands).not.toContain("editor.selectNextOccurrence"),
  )
  await page.getByText("foo foo").click()
  await userEvent.keyboard(`{Home}{${mod}>}d{/${mod}}x`)
  await expect.poll(shown).toEqual(["xfoo foo"])
})

test("with its default keys, Mod+D selects the word under the cursor", async () => {
  await mount("foo foo")
  await page.getByText("foo foo").click()
  await userEvent.keyboard(`{Home}{${mod}>}d{/${mod}}x`)
  await expect.poll(shown).toEqual(["x foo"])
})
