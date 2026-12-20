import { RegistryProvider } from "@effect/atom-react"
import { SessionRpcs } from "@ivin/contracts/session"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { fakeReviewCommentSlice } from "../../../core/fake-server/review-comment.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { DiffView } from "./diff-view.tsx"
import { LINES, bigHunks as hunks } from "./test-big-diff.ts"

// Below 30 frames a second, scrolling visibly stutters.
const MIN_FPS = 30
const FRAMES = 120
// Past this, one frame makes the window look frozen.
const MAX_FRAME_MS = 250
const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

const longestFrameWhile = async (run: () => Promise<unknown>) => {
  let longest = 0
  let watching = true
  let previous = performance.now()
  const watch = (now: number) => {
    longest = Math.max(longest, now - previous)
    previous = now
    if (watching) requestAnimationFrame(watch)
  }
  requestAnimationFrame(watch)
  await run()
  watching = false
  return longest
}

test("a 10,000-line diff opens without freezing, and scrolls at the frame rate", async () => {
  const sessionSlice = fakeSessionSlice()
  const server = composeFakeServer(
    sessionSlice,
    fakeFileSlice({ sessions: sessionSlice.sessions }),
    fakeReviewCommentSlice({ hasSession: (id) => sessionSlice.sessions.has(id) }),
    fakeSettingSlice(),
  )
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  server.diffs.set(`${session.workingFolder}/big.ts`, {
    kind: "text",
    status: "modified",
    hunks,
    added: LINES / 4,
    deleted: LINES / 8,
  })

  const open = async () => {
    await render(
      <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
        <div style={{ display: "flex", height: 600 }}>
          <DiffView
            kind="diff"
            sessionId={session.id}
            workingFolder={session.workingFolder}
            path="big.ts"
            onOpenFile={() => {}}
          />
        </div>
      </RegistryProvider>,
    )
    await expect.element(page.getByText("const").first()).toHaveClass("iv-syntax-keyword")
  }
  expect(await longestFrameWhile(open)).toBeLessThan(MAX_FRAME_MS)

  const scroller = document.querySelector<HTMLElement>(".cm-scroller")!
  const step = (scroller.scrollHeight - scroller.clientHeight) / FRAMES
  const start = await nextFrame()
  let last = start
  for (let frame = 1; frame <= FRAMES; frame++) {
    scroller.scrollTop = step * frame
    last = await nextFrame()
  }

  expect(scroller.scrollTop).toBeGreaterThan(100_000)
  const fps = (FRAMES * 1000) / (last - start)
  expect(fps).toBeGreaterThan(MIN_FPS)
})
