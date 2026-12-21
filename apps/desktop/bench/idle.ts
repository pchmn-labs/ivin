import { agentEvents, BenchApp, restoreProfile, sleep, type Version } from "./bench-app.ts"
import type { Results } from "./compare.ts"
import { cpuBetween, readUsage, roles } from "./process-usage.ts"
import { alternate, closeAll, type Step } from "./steps.ts"

// The app still starts agents and reads GitHub 40 seconds after its launch.
const SETTLE_MS = 50_000
const RUNS = 5
// Some of the app's polls run once a minute: a shorter window would hold one or none.
const WINDOW_MS = 60_000

const measureOnce = async (versions: ReadonlyArray<Version>, results: Results): Promise<void> => {
  const apps: BenchApp[] = []
  try {
    for (const version of versions) {
      restoreProfile(version)
      apps.push(await BenchApp.launch(version, { everyHarness: true }))
    }
    await sleep(SETTLE_MS)
    for (const { version } of apps) {
      const starts = agentEvents(version).filter(({ event }) => event === "start").length
      results.add(version.name, "Agent processes started at launch", "processes", starts)
    }
    const read = () => apps.map((app) => ({ at: Date.now(), usage: readUsage(app.pid) }))
    const start = read()
    await sleep(WINDOW_MS)
    const end = read()
    for (const [index, { version }] of apps.entries()) {
      const [from, to] = [start[index]!, end[index]!]
      for (const role of roles) {
        const cpuMs = cpuBetween(from.usage, to.usage, role) * 1000
        const perMinute = (cpuMs * 60_000) / (to.at - from.at)
        results.add(version.name, `Idle: ${role} CPU`, "ms per minute", perMinute)
        results.add(version.name, `Idle: ${role} memory`, "MB", to.usage.get(role)?.memoryMb ?? 0)
      }
    }
  } finally {
    await closeAll(apps)
  }
}

// Both versions are open at once, so what the machine does meanwhile reaches both.
export const measureIdle = async (
  versions: ReadonlyArray<Version>,
  results: Results,
  step: Step,
): Promise<void> => {
  for (let run = 0; run < RUNS; run++) {
    step(`idle: run ${run + 1} of ${RUNS}`)
    await measureOnce(alternate(versions, run), results)
  }
}
