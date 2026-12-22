import { BenchApp, restoreProfile, sleep, type Version } from "./bench-app.ts"
import type { Results } from "./compare.ts"
import { closeAll, type Step } from "./steps.ts"

const RUNS = 4
const SESSIONS = 12

const heapMb = async (app: BenchApp): Promise<number> => {
  // One collection can leave objects that only the next one frees.
  for (let i = 0; i < 3; i++) {
    await app.cdp.send("HeapProfiler.collectGarbage")
    await sleep(200)
  }
  return (await app.cdp.send("Runtime.getHeapUsage")).usedSize / 1024 / 1024
}

const closeTab = async (app: BenchApp, title: string): Promise<void> => {
  const { window, tabs } = app
  const open = await tabs.count()
  await window.getByTestId("tab").filter({ hasText: title }).hover()
  await window.getByRole("button", { name: `Close ${title}`, includeHidden: true }).click()
  const confirm = window.getByRole("dialog").getByRole("button", { name: "Stop and close" })
  // ivin asks only while the agent's turn has not ended.
  const deadline = Date.now() + 10_000
  while ((await tabs.count()) === open) {
    if (Date.now() > deadline) throw new Error(`The tab "${title}" did not close`)
    if (await confirm.isVisible()) await confirm.click({ timeout: 1000 }).catch(() => {})
    await sleep(30)
  }
}

const measureHeap = async (app: BenchApp, results: Results): Promise<void> => {
  const { name } = app.version
  await app.openProject("heap")
  await app.openSession("stays open")
  for (let i = 0; i < SESSIONS; i++) {
    const title = `round ${i}x`
    await app.openSession(title)
    await closeTab(app, title)
  }
  results.add(name, `Renderer heap after closing ${SESSIONS} sessions`, "MB", await heapMb(app))
  await app.closeProject("heap")
  results.add(name, "Renderer heap after closing a project", "MB", await heapMb(app))
}

export const measureMemory = async (
  versions: ReadonlyArray<Version>,
  results: Results,
  step: Step,
): Promise<void> => {
  for (let run = 0; run < RUNS; run++) {
    step(`memory: run ${run + 1} of ${RUNS}`)
    const apps: BenchApp[] = []
    try {
      for (const version of versions) {
        restoreProfile(version)
        apps.push(await BenchApp.launch(version))
      }
      // A heap size does not depend on how busy the machine is, so both run at once.
      await Promise.all(apps.map((app) => measureHeap(app, results)))
    } finally {
      await closeAll(apps)
    }
  }
}
