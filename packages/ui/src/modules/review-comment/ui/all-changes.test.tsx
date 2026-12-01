import { RegistryProvider } from "@effect/atom-react"
import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { ServerClient, serverClientLayerAtom } from "../../../core/server-client.ts"
import { AllChanges } from "./all-changes.tsx"

const mount = async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  const session = await Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* ServerClient
      const created = yield* client["session.create"]({ projectPath: "/p" })
      const common = { sessionId: created.id, path: "a.ts", kind: "working" as const }
      yield* client["reviewComment.add"]({
        ...common,
        quote: [{ kind: "added", text: "const b = 2" }],
        start: { oldLine: null, newLine: 2 },
        text: "Name it better.",
      })
      yield* client["reviewComment.add"]({
        ...common,
        quote: [{ kind: "added", text: "const gone = 0" }],
        start: { oldLine: null, newLine: 9 },
        text: "Remove this.",
      })
      return created
    }).pipe(Effect.provide(server.layer)),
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
  expect(text).toContain("+const b = 2")
  expect(text).toContain("Remove this.")
  expect(text).toContain("outdated")
  await expect.element(page.getByText("No drafts")).toBeVisible()
})
