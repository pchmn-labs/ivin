/// <reference types="@vitest/browser-playwright" />
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { SessionMark } from "../../modules/session/ui/session-mark.tsx"
import { Icon } from "../components/icon/icon.tsx"
import { syncLoops } from "./sync-loops.ts"

const spinStarts = () =>
  [...document.querySelectorAll(".iv-spinner")].flatMap((spinner) =>
    spinner
      .getAnimations()
      .filter((a) => a instanceof CSSAnimation && a.animationName === "iv-spin")
      .map((a) => a.startTime),
  )

test("spinners mounted at different times turn in phase", async () => {
  // The test setup zeroes every animation's duration, which would end the loop at once.
  const style = document.createElement("style")
  style.textContent = ".iv-spinner { animation-duration: 900ms !important; }"
  document.head.append(style)
  syncLoops()
  // A fragment from the start, so the first mark stays mounted when the others join it.
  const screen = await render(
    <>
      <SessionMark status="working" harness="claude" />
    </>,
  )
  await new Promise((resolve) => setTimeout(resolve, 50))
  await screen.rerender(
    <>
      <SessionMark status="working" harness="claude" />
      <SessionMark status="working" harness="codex" projectPath="/tmp/demo" />
      <Icon name="loader" />
    </>,
  )
  await expect.poll(spinStarts).toHaveLength(3)
  await expect.poll(spinStarts).toEqual([0, 0, 0])
})
