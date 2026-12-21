import type { Page } from "@playwright/test"
import { restoreProfile, sleep, withApp, type BenchApp, type Version } from "./bench-app.ts"
import { median, Results } from "./compare.ts"
import { filled, longSession } from "./profile.ts"
import { alternate, type Step } from "./steps.ts"

const RUNS = 10
// Another program can only make a launch slower, so the slowest ones say little about ivin.
const SLOWEST_DROPPED = 2
const TAB_SWITCHES = 10
const MESSAGES = 5

const showsText = (window: Page, text: string): Promise<number> =>
  window.evaluate(async (expected) => {
    const deadline = performance.now() + 30_000
    while (!document.querySelector("main")!.textContent.includes(expected)) {
      if (performance.now() > deadline) throw new Error(`"${expected}" never showed`)
      await new Promise(requestAnimationFrame)
    }
    return performance.now()
  }, text)

// Listens for the key in the page, so the time starts with the key and not with Playwright's call.
const timeToAnswer = async (app: BenchApp, message: string): Promise<number> => {
  const { window } = app
  const box = window.getByRole("textbox", { name: "Message" })
  await box.fill(message)
  await window.evaluate(() => {
    addEventListener("keydown", () => performance.mark("bench-sent"), { capture: true, once: true })
  })
  await box.press("Enter")
  const shown = await showsText(window, `echo: ${message}`)
  const sent = await window.evaluate(
    () => performance.getEntriesByName("bench-sent").at(-1)!.startTime,
  )
  return shown - sent
}

const measureLaunch = (version: Version, results: Results | null) => {
  restoreProfile(version)
  return withApp(version, { everyHarness: true }, async (app) => {
    const { window, tabs } = app
    await window.getByTestId("session-item").first().waitFor()
    results?.add(version.name, "Launch to sessions shown", "ms", Date.now() - app.launchedAt)
    // The app keeps working for a moment after the sessions show.
    await sleep(2000)

    const indexOf = async (title: string) =>
      (await tabs.allTextContents()).findIndex((text) => text.includes(title))
    const long = await indexOf(longSession)
    const started = await window.evaluate(() => performance.now())
    await app.selectTab(long)
    const opened = await showsText(window, filled(longSession))
    results?.add(version.name, "Open a session of 30,000 events", "ms", opened - started)

    const short = await indexOf("hello three")
    const switches: number[] = []
    for (let i = 0; i < TAB_SWITCHES; i++) {
      switches.push(await app.selectTab(i % 2 === 0 ? short : long))
      await sleep(100)
    }
    results?.add(version.name, "Switch tabs", "ms", median(switches))

    await app.selectTab(short)
    // The first message starts the agent, which the bench does not time.
    await app.send("warm up")
    await showsText(window, "echo: warm up")
    const answers: number[] = []
    for (let i = 0; i < MESSAGES; i++) {
      await sleep(300)
      answers.push(await timeToAnswer(app, `ping ${i}`))
    }
    results?.add(version.name, "Send a message to its first token shown", "ms", median(answers))
  })
}

export const measureSpeed = async (
  versions: ReadonlyArray<Version>,
  results: Results,
  step: Step,
): Promise<void> => {
  const runs = new Results()
  step("speed: warm-up")
  for (const version of versions) await measureLaunch(version, null)
  for (let run = 0; run < RUNS; run++) {
    step(`speed: run ${run + 1} of ${RUNS}`)
    for (const version of alternate(versions, run)) await measureLaunch(version, runs)
  }
  for (const { name, unit, ...values } of runs.measures.values()) {
    for (const version of ["before", "after"] as const) {
      const fastest = values[version].toSorted((a, b) => a - b).slice(0, RUNS - SLOWEST_DROPPED)
      for (const value of fastest) results.add(version, name, unit, value)
    }
  }
}
