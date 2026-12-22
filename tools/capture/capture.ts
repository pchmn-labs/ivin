import { execFileSync } from "node:child_process"
import { mkdirSync } from "node:fs"
import { availableParallelism } from "node:os"
import { basename, dirname, join } from "node:path"

// The one method of Playwright's `Page` used here: this folder has no Playwright.
interface CapturedPage {
  readonly evaluate: (run: () => Promise<void>) => Promise<void>
}

// Waits out the transitions a click or a hover started; a spinner never ends, and a scroll-driven fade runs as long as its scroller.
export const settle = (page: CapturedPage) =>
  page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    await frame()
    await frame()
    const deadline = performance.now() + 2000
    const running = () =>
      document
        .getAnimations()
        .some(
          (animation) =>
            animation.playState === "running" &&
            animation.timeline === document.timeline &&
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
    while (running() && performance.now() < deadline) await frame()
  })

// Runs `run` on every item, several at once; `SHOT_JOBS` sets how many.
export const runSeveral = async <Item>(
  items: ReadonlyArray<Item>,
  run: (item: Item) => Promise<void>,
) => {
  const asked = Math.floor(Number(process.env["SHOT_JOBS"]))
  const jobs = asked >= 1 ? asked : Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)))
  const queue = [...items]
  await Promise.all(
    Array.from({ length: Math.min(jobs, queue.length) }, async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) await run(next)
    }),
  )
}

// The capture an agent reads: the Retina one costs it 2 to 4 times the tokens.
export const reducedCopy = (path: string) => {
  // Only macOS has sips, and only an agent on macOS reads the reduced copies.
  if (process.platform !== "darwin") return path
  const small = join(dirname(path), "small", basename(path))
  mkdirSync(dirname(small), { recursive: true })
  execFileSync("sips", ["-Z", "1200", path, "--out", small], { stdio: "ignore" })
  return small
}
