import { RegistryProvider } from "@effect/atom-react"
import { SessionRpcs } from "@ivin/contracts/session"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { AppState, untilOpenSessions } from "../../../core/test-app-state.tsx"
import type * as MarkdownModule from "../../../core/components/markdown/markdown.tsx"
import { SessionMarkdown } from "./session-markdown.tsx"

const inCodeBlockReads = vi.hoisted(() => ({ count: 0 }))

// SessionInlineCode reads this on every render, so it counts the renders of the components under the links context.
vi.mock("../../../core/components/markdown/markdown.tsx", async (importOriginal) => {
  const original = await importOriginal<typeof MarkdownModule>()
  return {
    ...original,
    useInCodeBlock: () => {
      inCodeBlockReads.count++
      return original.useInCodeBlock()
    },
  }
})

test("a token streamed into the last block does not render the finished blocks' links again", async () => {
  const sessionSlice = fakeSessionSlice()
  const server = composeFakeServer(
    fakeProjectSlice(),
    sessionSlice,
    fakeFileSlice({ sessions: sessionSlice.sessions }),
  )
  server.openProject("/p")
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  server.files.set(`${session.workingFolder}/a.txt`, { kind: "text", text: "" })
  const finished = "See `a.txt` and [docs](https://example.com).\n\n"
  const view = (text: string) => (
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <AppState />
      <SessionMarkdown text={text} sessionId={session.id} />
    </RegistryProvider>
  )
  const { rerender } = await render(view(`${finished}Next`))
  await untilOpenSessions(1)
  await expect.element(page.getByRole("link", { name: "a.txt" })).toBeVisible()
  const before = inCodeBlockReads.count

  await rerender(view(`${finished}Next token`))

  await expect.element(page.getByText("Next token")).toBeVisible()
  expect(inCodeBlockReads.count).toBe(before)
})

test("paths show as chips told apart by their folders, and a selection copied from the question gives them as written", async () => {
  const sessionSlice = fakeSessionSlice()
  const server = composeFakeServer(
    fakeProjectSlice(),
    sessionSlice,
    fakeFileSlice({ sessions: sessionSlice.sessions }),
  )
  server.openProject("/p")
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  for (const path of ["src/ui/index.ts", "src/rules/index.ts", "a.txt"])
    server.files.set(`${session.workingFolder}/${path}`, { kind: "text", text: "" })
  const text = "See `src/ui/index.ts`, `src/rules/index.ts:3`, [a.txt](a.txt) and `pnpm check`."
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <AppState />
      <p>Where?</p>
      <p style={{ userSelect: "none" }}>12:04</p>
      <SessionMarkdown text={text} sessionId={session.id} />
    </RegistryProvider>,
  )
  await untilOpenSessions(1)
  await expect.element(page.getByRole("link", { name: "ui/index.ts" })).toBeVisible()
  await expect.element(page.getByRole("link", { name: "rules/index.ts:3" })).toBeVisible()
  await expect.element(page.getByRole("link", { name: "a.txt" })).toBeVisible()

  const question = page.getByText("Where?").element()
  const range = document.createRange()
  range.setStartBefore(question)
  range.setEndAfter(page.getByText(/^See/).element())
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
  const copy = new ClipboardEvent("copy", {
    clipboardData: new DataTransfer(),
    bubbles: true,
    cancelable: true,
  })
  question.dispatchEvent(copy)

  expect(copy.clipboardData!.getData("text/plain")).toBe(
    "Where?\n\nSee `src/ui/index.ts`, `src/rules/index.ts:3`, a.txt and pnpm check.",
  )

  const name = page.getByRole("link", { name: "ui/index.ts" }).getByText("ui/index.ts").element()
  range.selectNodeContents(name)
  const copyInside = new ClipboardEvent("copy", {
    clipboardData: new DataTransfer(),
    bubbles: true,
    cancelable: true,
  })
  name.dispatchEvent(copyInside)
  expect(copyInside.clipboardData!.getData("text/plain")).toBe("`src/ui/index.ts`")
})

test("an image from the web, which the window cannot load, shows as a link to it", async () => {
  const server = composeFakeServer(fakeProjectSlice(), fakeSessionSlice())
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <SessionMarkdown
        text="![diagram](https://example.com/d.png) [![build](https://example.com/b.svg)](https://example.com/ci)"
        sessionId="s1"
      />
    </RegistryProvider>,
  )
  await expect
    .element(page.getByRole("link", { name: "diagram" }))
    .toHaveAttribute("href", "https://example.com/d.png")
  await expect
    .element(page.getByRole("link", { name: "build" }))
    .toHaveAttribute("href", "https://example.com/ci")
  expect(page.getByRole("img").elements()).toHaveLength(0)
})
