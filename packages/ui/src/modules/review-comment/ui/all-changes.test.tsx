import { RegistryProvider } from "@effect/atom-react"
import { EditorView } from "@codemirror/view"
import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { SessionRpcs } from "@ivin/contracts/session"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { userEvent } from "vitest/browser"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { fakeKeybindingSlice } from "../../../core/fake-server/keybinding.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeReviewCommentSlice } from "../../../core/fake-server/review-comment.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { useKeyboardHandler } from "../../keybinding/hooks/use-keyboard-handler.ts"
import { bigHunks } from "../../file/ui/test-big-diff.ts"
import { AllChanges } from "./all-changes.tsx"
import { AppState, untilOpenSessions } from "../../../core/test-app-state.tsx"

const makeAllChangesServer = () => {
  const clock = makeFakeClock()
  const session = fakeSessionSlice({ clock })
  return composeFakeServer(
    fakeProjectSlice({ clock }),
    session,
    fakeFileSlice({ sessions: session.sessions }),
    fakeReviewCommentSlice({ clock, hasSession: (id) => session.sessions.has(id) }),
    fakeKeybindingSlice(),
    fakeSettingSlice(),
  )
}

const mount = async () => {
  const server = makeAllChangesServer()
  server.openProject("/p")
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  const common = { sessionId: session.id, path: "a.ts", kind: "working" as const }
  await server.call(ReviewCommentRpcs, (client) =>
    client["reviewComment.add"]({
      ...common,
      quote: [{ kind: "added", text: "const b = 2" }],
      start: { oldLine: null, newLine: 2 },
      text: "Name it better.",
    }),
  )
  await server.call(ReviewCommentRpcs, (client) =>
    client["reviewComment.add"]({
      ...common,
      quote: [{ kind: "added", text: "const gone = 0" }],
      start: { oldLine: null, newLine: 9 },
      text: "Remove this.",
    }),
  )
  server.diffs.set(`${session.workingFolder}/a.ts`, {
    kind: "text",
    status: "modified",
    added: 1,
    deleted: 0,
    hunks: [
      {
        header: "@@ -1,1 +1,2 @@",
        lines: [
          { kind: "context", text: "const a = 1", oldLine: 1, newLine: 1, changed: null },
          { kind: "added", text: "const b = 2", oldLine: null, newLine: 2, changed: null },
        ],
      },
    ],
  })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <AppState />
      <div style={{ display: "flex", height: 400 }}>
        <AllChanges
          sessionId={session.id}
          workingFolder={session.workingFolder}
          kind="working"
          paths={["a.ts"]}
          kinds={[{ value: "working", label: "Uncommitted", count: 1 }]}
          onKindChange={() => {}}
          onOpenFile={() => {}}
        />
      </div>
    </RegistryProvider>,
  )
  // The review is sent only for a session the window already lists.
  await untilOpenSessions(1)
  return server
}

test("a draft whose lines left the diff shows as outdated, and Send review still carries it", async () => {
  const server = await mount()
  await expect.element(page.getByText("2 drafts")).toBeVisible()
  await expect.element(page.getByText("1 outdated")).toBeVisible()

  await page.getByRole("button", { name: "Send review" }).click()

  await vi.waitFor(() => expect(server.sentMessages).toHaveLength(1))
  const { text } = server.sentMessages[0]!
  expect(text).toContain("Name it better.")
  expect(text).toContain("Remove this.")
  await expect.element(page.getByText("No drafts")).toBeVisible()
})

// DEBUG(ci): state of the page when a wait fails.
const dump = async (label: string) => {
  const frame = await Promise.race([
    new Promise((resolve) => requestAnimationFrame(() => resolve("raf ok"))),
    new Promise((resolve) => setTimeout(() => resolve("raf stuck"), 500)),
  ])
  const scroller = document.querySelector<HTMLElement>(".iv-all-changes__scroll")
  console.log(
    "DEBUG",
    label,
    JSON.stringify({
      hasFocus: document.hasFocus(),
      visibility: document.visibilityState,
      frame,
      active:
        document.activeElement?.closest("section")?.getAttribute("aria-label") ??
        document.activeElement?.tagName,
      caret: caret(),
      scrollTop: scroller?.scrollTop,
      clientHeight: scroller?.clientHeight,
      sections: [...document.querySelectorAll("section")].map(
        (s) =>
          `${s.getAttribute("aria-label")}:${Math.round(s.getBoundingClientRect().height)}${s.querySelector(".cm-editor") ? "D" : ""}`,
      ),
    }),
  )
}
const debugWait = async (label: string, check: () => void, timeout = 2000) => {
  try {
    await vi.waitFor(check, { timeout })
  } catch (error) {
    await dump(label)
    throw error
  }
}

function KeyboardHandler() {
  useKeyboardHandler()
  return null
}

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

const viewOf = (path: string) =>
  EditorView.findFromDOM(
    document.querySelector(`section[aria-label="${path}"] .cm-editor`) as HTMLElement,
  )!

const caret = () => {
  const editor = document.activeElement?.closest(".cm-editor")
  const view = editor ? EditorView.findFromDOM(editor as HTMLElement) : null
  if (!view?.hasFocus) return null
  const { state } = view
  return {
    path: editor!.closest("section")!.getAttribute("aria-label"),
    row: state.doc.lineAt(state.selection.main.head).number - 1,
  }
}

test("the keyboard comments on the caret's line, moves between files and sends the review", async () => {
  const server = makeAllChangesServer()
  server.openProject("/p")
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  const line = (
    kind: "context" | "added" | "deleted",
    text: string,
    oldLine: number | null,
    newLine: number | null,
  ) => ({ kind, text, oldLine, newLine, changed: null }) as const
  server.diffs.set(`${session.workingFolder}/a.ts`, {
    kind: "text",
    status: "modified",
    added: 1,
    deleted: 0,
    hunks: [
      {
        header: "@@ -1,1 +1,2 @@",
        lines: [line("context", "const a = 1", 1, 1), line("added", "const b = 2", null, 2)],
      },
    ],
  })
  server.diffs.set(`${session.workingFolder}/b.ts`, {
    kind: "text",
    status: "modified",
    added: 1,
    deleted: 1,
    hunks: [
      {
        header: "@@ -1,1 +1,1 @@",
        lines: [line("deleted", "let x", 1, null), line("added", "let y", null, 1)],
      },
    ],
  })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <KeyboardHandler />
      <AppState />
      <div style={{ display: "flex", height: 400 }}>
        <AllChanges
          sessionId={session.id}
          workingFolder={session.workingFolder}
          kind="working"
          paths={["a.ts", "b.ts"]}
          kinds={[{ value: "working", label: "Uncommitted", count: 2 }]}
          onKindChange={() => {}}
          onOpenFile={() => {}}
        />
      </div>
    </RegistryProvider>,
  )

  await vi.waitFor(() => expect(caret()).toEqual({ path: "a.ts", row: 1 }))
  // The review is sent only for a session the window already lists.
  await untilOpenSessions(1)

  await userEvent.keyboard(`{${mod}>}/{/${mod}}`)
  await expect.element(page.getByRole("textbox", { name: "Comment" })).toHaveFocus()
  await userEvent.keyboard(`Rename it.{${mod}>}{Enter}{/${mod}}`)
  await expect.element(page.getByText("1 draft")).toBeVisible()
  await vi.waitFor(() => expect(caret()).toEqual({ path: "a.ts", row: 1 }))

  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")
  await vi.waitFor(() => expect(caret()).toEqual({ path: "b.ts", row: 0 }))

  viewOf("b.ts").dispatch({ selection: { anchor: 0, head: viewOf("b.ts").state.doc.length } })
  await userEvent.keyboard(`{${mod}>}/{/${mod}}`)
  await expect.element(page.getByRole("textbox", { name: "Comment" })).toHaveFocus()
  await userEvent.keyboard("{Escape}")
  await vi.waitFor(() => expect(caret()).toEqual({ path: "b.ts", row: 1 }))

  await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}")
  await vi.waitFor(() => expect(caret()).toEqual({ path: "a.ts", row: 1 }))

  await userEvent.keyboard(`{${mod}>}{Alt>}{Enter}{/Alt}{/${mod}}`)
  await vi.waitFor(() => expect(server.sentMessages).toHaveLength(1))
  expect(server.sentMessages[0]!.text).toContain("const b = 2")
  expect(server.sentMessages[0]!.text).toContain("Rename it.")
})

test("the next-file key reaches a file below the view, whose diff was not drawn yet", async () => {
  const server = makeAllChangesServer()
  server.openProject("/p")
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  const paths = Array.from({ length: 20 }, (_, n) => `f${n}.ts`)
  for (const path of paths)
    server.diffs.set(`${session.workingFolder}/${path}`, {
      kind: "text",
      status: "modified",
      added: 20,
      deleted: 10,
      hunks: bigHunks.slice(0, 10),
    })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <KeyboardHandler />
      <div style={{ display: "flex", height: 400 }}>
        <AllChanges
          sessionId={session.id}
          workingFolder={session.workingFolder}
          kind="working"
          paths={paths}
          kinds={[{ value: "working", label: "Uncommitted", count: paths.length }]}
          onKindChange={() => {}}
          onOpenFile={() => {}}
        />
      </div>
    </RegistryProvider>,
  )
  await debugWait("A caret f0", () => expect(caret()?.path).toBe("f0.ts"))
  // Files drawn while f0 was a placeholder are put back once it grows; one focused before that lands loses the focus.
  await debugWait("Drawn files kept", () => {
    const view = document.querySelector(".iv-all-changes__scroll")!.getBoundingClientRect()
    for (const editor of document.querySelectorAll("section .cm-editor")) {
      const { top, bottom } = editor.closest("section")!.getBoundingClientRect()
      expect(top < view.bottom + 3 * view.height && bottom > view.top - 3 * view.height).toBe(true)
    }
  })
  const last = paths.findLast(
    (path) => document.querySelector(`section[aria-label="${path}"] .cm-editor`) !== null,
  )!
  expect(last).not.toBe(paths.at(-1))
  const next = paths[paths.indexOf(last) + 1]!
  expect(document.querySelector(`section[aria-label="${next}"] .cm-editor`)).toBeNull()
  viewOf(last).focus()

  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")

  // The file is drawn, read and highlighted first, which a loaded machine takes over a second to do.
  await debugWait("A caret next", () => expect(caret()).toEqual({ path: next, row: 3 }), 3000)
})

test("the next-file key skips a file that shows a message in place of a diff", async () => {
  const server = makeAllChangesServer()
  server.openProject("/p")
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  for (const path of ["a.ts", "c.ts"])
    server.diffs.set(`${session.workingFolder}/${path}`, {
      kind: "text",
      status: "modified",
      added: 20,
      deleted: 10,
      hunks: bigHunks.slice(0, 1),
    })
  server.diffs.set(`${session.workingFolder}/b.png`, { kind: "binary" })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <KeyboardHandler />
      <div style={{ display: "flex", height: 400 }}>
        <AllChanges
          sessionId={session.id}
          workingFolder={session.workingFolder}
          kind="working"
          paths={["a.ts", "b.png", "c.ts"]}
          kinds={[{ value: "working", label: "Uncommitted", count: 3 }]}
          onKindChange={() => {}}
          onOpenFile={() => {}}
        />
      </div>
    </RegistryProvider>,
  )
  await debugWait("B caret a", () => expect(caret()?.path).toBe("a.ts"))
  await expect.element(page.getByText("Binary file", { exact: false })).toBeVisible()

  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")

  await debugWait("B caret c", () => expect(caret()).toEqual({ path: "c.ts", row: 3 }))
})

test(
  "a file scrolled far away goes back to a placeholder of the same height, with no jump",
  { timeout: 20_000 },
  async () => {
    const server = makeAllChangesServer()
    server.openProject("/p")
    const session = await server.call(SessionRpcs, (client) =>
      client["session.create"]({ projectPath: "/p" }),
    )
    const paths = Array.from({ length: 12 }, (_, n) => `f${n}.ts`)
    for (const path of paths)
      server.diffs.set(`${session.workingFolder}/${path}`, {
        kind: "text",
        status: "modified",
        added: 20,
        deleted: 10,
        hunks: bigHunks.slice(0, 10),
      })
    await render(
      <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
        <div style={{ display: "flex", height: 400 }}>
          <AllChanges
            sessionId={session.id}
            workingFolder={session.workingFolder}
            kind="working"
            paths={paths}
            kinds={[{ value: "working", label: "Uncommitted", count: paths.length }]}
            onKindChange={() => {}}
            onOpenFile={() => {}}
          />
        </div>
      </RegistryProvider>,
    )
    const section = (path: string) =>
      document.querySelector<HTMLElement>(`section[aria-label="${path}"]`)!
    await debugWait("C f0 drawn", () =>
      expect(section("f0.ts").querySelector(".cm-editor")).not.toBeNull(),
    )
    await debugWait("C caret f0", () => expect(caret()?.path).toBe("f0.ts"))
    // The file with the caret stays drawn wherever it scrolls.
    viewOf("f0.ts").contentDOM.blur()
    const height = section("f0.ts").getBoundingClientRect().height
    const scroller = document.querySelector<HTMLElement>(".iv-all-changes__scroll")!

    // At the end, f0 is far past the drawn files whatever their heights are once read.
    await debugWait(
      "C f0 undrawn",
      () => {
        scroller.scrollTop = scroller.scrollHeight
        expect(section("f0.ts").querySelector(".cm-editor")).toBeNull()
      },
      3000,
    )
    const top = scroller.scrollTop

    expect(section("f0.ts").getBoundingClientRect().height).toBe(height)
    expect(scroller.scrollTop).toBe(top)
    expect(document.querySelectorAll(".cm-editor").length).toBeLessThan(paths.length)
  },
)
