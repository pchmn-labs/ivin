import { RegistryProvider } from "@effect/atom-react"
import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { ServerClient, serverClientLayerAtom } from "../../../core/server-client.ts"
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
  const server = makeFakeServer()
  server.openProject("/p")
  const session = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* ServerClient)["session.create"]({ projectPath: "/p" })
    }).pipe(Effect.provide(server.layer)),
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
