import { RegistryProvider } from "@effect/atom-react"
import { SessionRpcs } from "@ivin/contracts/session"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { fakeReviewCommentSlice } from "../../../core/fake-server/review-comment.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { LINES, bigHunks } from "../../file/ui/test-big-diff.ts"
import { AllChanges } from "./all-changes.tsx"

const makeAllChangesPerfServer = () => {
  const clock = makeFakeClock()
  const session = fakeSessionSlice({ clock })
  return composeFakeServer(
    session,
    fakeFileSlice({ sessions: session.sessions }),
    fakeReviewCommentSlice({ clock, hasSession: (id) => session.sessions.has(id) }),
    fakeSettingSlice(),
  )
}

// Below 30 frames a second, scrolling visibly stutters.
const MIN_FPS = 30
const FRAMES = 120
const FILES = ["big.ts", "other.ts"]

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

test("two 10,000-line diffs scroll at the frame rate in All changes", async () => {
  const server = makeAllChangesPerfServer()
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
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

test("All changes opens on 300 changed files within a second", async () => {
  const server = makeAllChangesPerfServer()
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  const paths = Array.from({ length: 300 }, (_, n) => `src/file-${n}.ts`)
  for (const path of paths)
    server.diffs.set(`${session.workingFolder}/${path}`, {
      kind: "text",
      status: "modified",
      hunks: bigHunks.slice(0, 10),
      added: 20,
      deleted: 10,
    })

  const start = performance.now()
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ display: "flex", height: 600 }}>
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
  await expect.element(page.getByText("const").first()).toHaveClass("iv-syntax-keyword")
  const shown = performance.now() - start
  // Settled once 10 frames in a row each take under 50 ms.
  let smooth = 0
  let last = await nextFrame()
  while (smooth < 10) {
    const now = await nextFrame()
    smooth = now - last < 50 ? smooth + 1 : 0
    last = now
  }
  const settled = performance.now() - start
  console.log(`300 files: shown ${Math.round(shown)} ms, settled ${Math.round(settled)} ms`)

  expect(settled).toBeLessThan(1000)
})
