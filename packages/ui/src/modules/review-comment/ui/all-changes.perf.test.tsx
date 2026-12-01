import { RegistryProvider } from "@effect/atom-react"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { ServerClient, serverClientLayerAtom } from "../../../core/server-client.ts"
import { LINES, bigHunks } from "../../file/ui/test-big-diff.ts"
import { AllChanges } from "./all-changes.tsx"

// Below 30 frames a second, scrolling visibly stutters.
const MIN_FPS = 30
const FRAMES = 120
const FILES = ["big.ts", "other.ts"]

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

test("two 10,000-line diffs scroll at the frame rate in All changes", async () => {
  const server = makeFakeServer()
  const session = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* ServerClient)["session.create"]({ projectPath: "/p" })
    }).pipe(Effect.provide(server.layer)),
  )
  for (const path of FILES)
    server.diffs.set(`${session.workingFolder}/${path}`, {
      kind: "text",
      status: "modified",
      hunks: bigHunks,
      added: LINES / 4,
      deleted: LINES / 8,
    })

  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ display: "flex", height: 600 }}>
        <AllChanges
          sessionId={session.id}
          workingFolder={session.workingFolder}
          kind="working"
          paths={FILES}
          kinds={[{ value: "working", label: "Uncommitted", count: FILES.length }]}
          onKindChange={() => {}}
          onOpenFile={() => {}}
        />
      </div>
    </RegistryProvider>,
  )
  await expect.element(page.getByText("const").first()).toHaveClass("iv-syntax-keyword")

  const scroller = document.querySelector<HTMLElement>(".iv-all-changes__scroll")!
  const step = (scroller.scrollHeight - scroller.clientHeight) / FRAMES
  const start = await nextFrame()
  let last = start
  for (let frame = 1; frame <= FRAMES; frame++) {
    scroller.scrollTop = step * frame
    last = await nextFrame()
  }

  expect(scroller.scrollTop).toBeGreaterThan(100_000)
  expect((FRAMES * 1000) / (last - start)).toBeGreaterThan(MIN_FPS)
})
