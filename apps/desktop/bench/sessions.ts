import type { Page } from "@playwright/test"
import { appendFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import {
  agentEvents,
  BenchApp,
  databaseFile,
  goFile,
  restoreProfile,
  sleep,
  type RendererMetrics,
  type Version,
} from "./bench-app.ts"
import { median, type Results } from "./compare.ts"
import { cpuBetween, readUsage, roles, type ProcessUsage, type Role } from "./process-usage.ts"
import { alternate, closeAll, type Step } from "./steps.ts"
import { missingParts, streamEnd, streamMessage, type Stream } from "./stream.ts"

const RUNS = 6
const LEVELS = [1, 10, 20, 40]
const HIDDEN_SESSIONS = 20
// One session stays without a stream, to show it while the others work.
const TABS = Math.max(...LEVELS) + 1
const QUIET_TAB = TABS - 1
const WINDOW_MS = 4000
// 50 deltas per second for each session.
const DELTAS_PER_STEP = 50
const PACE_MS = 20
// The streams outlast the measured window.
const STEPS = 7
const STORE_TIMEOUT_MS = 20_000

// Found nowhere else in a transcript, so a search for it finds one stream's events.
let lastStreamId = Date.now()

interface Running {
  readonly streams: ReadonlyArray<Stream>
  readonly id: number
}

const startStreams = async (app: BenchApp, count: number): Promise<Running> => {
  const id = ++lastStreamId
  const streams = Array.from({ length: count }, (_, index): Stream => {
    return { label: `s${index}`, steps: STEPS, deltas: DELTAS_PER_STEP, paceMs: PACE_MS, id }
  })
  for (const [index, stream] of streams.entries()) {
    await app.selectTab(index)
    await app.send(streamMessage(stream))
    await app.window
      .getByRole("main")
      .getByText(streamMessage(stream), { exact: true })
      .first()
      .waitFor()
  }
  // Written then renamed, so no agent reads half of it.
  const file = goFile(app.version, id)
  writeFileSync(`${file}.tmp`, String(Date.now() + 300))
  renameSync(`${file}.tmp`, file)
  await sleep(800)
  return { streams, id }
}

const agentEnds = (app: BenchApp, { streams, id }: Running): ReadonlyMap<string, number> => {
  const ends = new Map(streams.map(({ label }) => [streamEnd(label, id), label]))
  return new Map(
    agentEvents(app.version).flatMap(({ event, at }) => {
      const label = ends.get(event)
      return label === undefined ? [] : [[label, at] as const]
    }),
  )
}

const storedText = (app: BenchApp, { id }: Running): ReadonlyMap<string, string> => {
  const db = new DatabaseSync(databaseFile(app.version), { readOnly: true })
  try {
    const rows = db
      .prepare(
        "SELECT session_id AS session, payload FROM transcript_events WHERE payload LIKE ? ORDER BY sequence",
      )
      .all(`%${id}%`) as { session: string; payload: string }[]
    const bySession = new Map<string, string>()
    for (const { session, payload } of rows) {
      bySession.set(session, `${bySession.get(session) ?? ""}\n${payload}`)
    }
    return new Map(
      [...bySession.values()].flatMap((text) => {
        const label = new RegExp(`stream (\\S+) [\\d ]+ ${id}\\b`).exec(text)?.[1]
        return label === undefined ? [] : [[label, text] as const]
      }),
    )
  } finally {
    db.close()
  }
}

// Waits until every agent is done and every word it sent is in the database.
const untilStored = async (app: BenchApp, running: Running): Promise<void> => {
  const deadline = Date.now() + STORE_TIMEOUT_MS
  while (agentEnds(app, running).size < running.streams.length) {
    if (Date.now() > deadline) throw new Error("An agent did not finish its stream")
    await sleep(100)
  }
  for (;;) {
    const stored = storedText(app, running)
    const incomplete = running.streams.flatMap((stream) => {
      const missing = missingParts(stream, stored.get(stream.label) ?? "")
      return missing.length === 0 ? [] : [`${stream.label}: ${missing.length} (${missing[0]}…)`]
    })
    if (incomplete.length === 0) return
    if (Date.now() > deadline) {
      throw new Error(
        `With ${running.streams.length} sessions streaming, the stored transcripts of "${app.version.name}" miss parts of what the agents sent: ${incomplete.join(", ")}`,
      )
    }
    await sleep(250)
  }
}

interface Reading {
  readonly at: number
  readonly metrics: RendererMetrics
  readonly usage: ReadonlyMap<Role, ProcessUsage>
}

const read = async (app: BenchApp): Promise<Reading> => ({
  at: Date.now(),
  metrics: await app.rendererMetrics(),
  usage: readUsage(app.pid),
})

const addProcesses = (
  results: Results,
  version: Version,
  scenario: string,
  start: Reading,
  end: Reading,
): void => {
  const seconds = (end.at - start.at) / 1000
  const add = (what: string, unit: "% of a core" | "MB", value: number) =>
    results.add(version.name, `${scenario}: ${what}`, unit, value)
  const busy = end.metrics["TaskDuration"]! - start.metrics["TaskDuration"]!
  add("renderer main thread", "% of a core", (busy / seconds) * 100)
  for (const role of roles) {
    add(`${role} CPU`, "% of a core", (cpuBetween(start.usage, end.usage, role) / seconds) * 100)
  }
  for (const role of roles) add(`${role} memory`, "MB", end.usage.get(role)?.memoryMb ?? 0)
}

export interface Scenario {
  readonly name: string
  readonly streams: number
  readonly shownTab: number
}

export const scenarios: ReadonlyArray<Scenario> = [
  { name: "No session working", streams: 0, shownTab: QUIET_TAB },
  { name: "1 shown session streaming", streams: 1, shownTab: 0 },
  {
    name: `${HIDDEN_SESSIONS} sessions streaming, not shown`,
    streams: HIDDEN_SESSIONS,
    shownTab: QUIET_TAB,
  },
]

// Nothing else touches the window meanwhile: typing, or a frame probe, makes each running spinner cost more.
export const duringScenario = async (
  app: BenchApp,
  { streams, shownTab }: Scenario,
  measure: () => Promise<void>,
): Promise<void> => {
  const running = streams > 0 ? await startStreams(app, streams) : null
  await app.selectTab(shownTab)
  await sleep(500)
  await measure()
  if (running !== null) await untilStored(app, running)
  await sleep(500)
}

const measureScenario = (app: BenchApp, scenario: Scenario, results: Results): Promise<void> =>
  duringScenario(app, scenario, async () => {
    const start = await read(app)
    await sleep(WINDOW_MS)
    const end = await read(app)
    const seconds = (end.at - start.at) / 1000
    for (const [metric, name] of [
      ["RecalcStyleCount", "style recalculations"],
      ["LayoutCount", "layouts"],
    ] as const) {
      const count = end.metrics[metric]! - start.metrics[metric]!
      results.add(app.version.name, `${scenario.name}: ${name}`, "per second", count / seconds)
    }
    addProcesses(results, app.version, scenario.name, start, end)
  })

const recordFrames = (window: Page) =>
  window.evaluateHandle(() => {
    const gaps: number[] = []
    let last = performance.now()
    let running = true
    const frame = (now: number) => {
      gaps.push(now - last)
      last = now
      if (running) requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    return {
      stop: () => {
        running = false
        return gaps
      },
    }
  })

const typeAndErase = async (window: Page): Promise<void> => {
  await window.getByRole("textbox", { name: "Message" }).click()
  await window.keyboard.type("abcdef", { delay: 40 })
  for (let i = 0; i < 6; i++) await window.keyboard.press("Backspace")
}

const measureLevel = async (app: BenchApp, level: number, results: Results): Promise<void> => {
  const { window, version } = app
  const scenario = `${level} ${level === 1 ? "session" : "sessions"} streaming, in use`
  const running = await startStreams(app, level)
  const start = await read(app)
  const frames = await recordFrames(window)
  const switches: number[] = []
  let shown = level - 1
  for (let i = 0; Date.now() - start.at < WINDOW_MS; i++) {
    if (level > 1) {
      shown = i % level
      switches.push(await app.selectTab(shown))
    }
    await typeAndErase(window)
    await sleep(200)
  }
  const gaps = await frames.evaluate((recorder) => recorder.stop())
  const end = await read(app)
  await frames.dispose()

  const label = `s${shown}`
  const displayedAt = await window.evaluate(
    async ([text, timeoutMs]) => {
      const start = Date.now()
      while (!document.querySelector("main")!.textContent.includes(text)) {
        if (Date.now() - start > timeoutMs) throw new Error(`"${text}" never showed`)
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      return Date.now()
    },
    [streamEnd(label, running.id), STORE_TIMEOUT_MS] as const,
  )
  await untilStored(app, running)
  const ends = agentEnds(app, running)
  if (Math.min(...ends.values()) < end.at) {
    throw new Error(`${scenario}: the streams of "${version.name}" ended before the measure did`)
  }

  const add = (what: string, unit: "ms" | "fps", value: number) =>
    results.add(version.name, `${scenario}: ${what}`, unit, value)
  const seconds = (end.at - start.at) / 1000
  const busyMs = (end.metrics["TaskDuration"]! - start.metrics["TaskDuration"]!) * 1000
  add("frames per second", "fps", gaps.length / seconds)
  add("longest frame", "ms", Math.max(...gaps))
  add("renderer work per frame", "ms", busyMs / gaps.length)
  if (switches.length > 0) add("tab switch", "ms", median(switches))
  add("last agent output to its display", "ms", displayedAt - ends.get(label)!)
  addProcesses(results, version, scenario, start, end)
  await sleep(500)
}

const launchWithSessions = async (version: Version): Promise<BenchApp> => {
  restoreProfile(version)
  const app = await BenchApp.launch(version)
  try {
    await app.openProject("streams")
    for (let i = 0; i < TABS; i++) await app.startSession(`warm ${i}`)
    const answered = () => agentEvents(version).filter(({ event }) => event.startsWith("echo: "))
    const deadline = Date.now() + 60_000
    while (answered().length < TABS) {
      if (Date.now() > deadline)
        throw new Error("The agents of the open sessions did not all answer")
      await sleep(100)
    }
    return app
  } catch (error) {
    await app.close()
    throw error
  }
}

const launchAll = async (versions: ReadonlyArray<Version>): Promise<ReadonlyArray<BenchApp>> => {
  const launches = await Promise.allSettled(versions.map((version) => launchWithSessions(version)))
  const apps = launches.flatMap((launch) => (launch.status === "fulfilled" ? [launch.value] : []))
  const failed = launches.find((launch) => launch.status === "rejected")
  if (failed === undefined) return apps
  await closeAll(apps)
  throw failed.reason
}

export const measureSessions = async (
  versions: ReadonlyArray<Version>,
  results: Results,
  step: Step,
): Promise<void> => {
  for (let run = 0; run < RUNS; run++) {
    step(`sessions: run ${run + 1} of ${RUNS}`)
    const apps = await launchAll(versions)
    try {
      await sleep(1500)
      // One version works at a time, and the other waits without using the CPU.
      for (const scenario of scenarios) {
        for (const app of alternate(apps, run)) await measureScenario(app, scenario, results)
      }
      for (const level of LEVELS) {
        for (const app of alternate(apps, run)) await measureLevel(app, level, results)
      }
    } finally {
      await closeAll(apps)
    }
  }
}

const TRACE_MS = 3000

const traceFile = (version: Version, scenario: Scenario) =>
  `${version.name}-${scenario.name.toLowerCase().replaceAll(/\W+/g, "-")}.json`

// Through CDP, as DevTools records its own: Electron's `contentTracing` writes a format DevTools cannot open.
const recordTrace = async ({ cdp }: BenchApp, path: string): Promise<void> => {
  const complete = new Promise<string>((resolve, reject) => {
    cdp.once("Tracing.tracingComplete", ({ stream }) =>
      stream === undefined ? reject(new Error("The trace holds no data")) : resolve(stream),
    )
  })
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    traceConfig: {
      includedCategories: [
        "devtools.timeline",
        "disabled-by-default-devtools.timeline",
        "disabled-by-default-devtools.timeline.frame",
        "disabled-by-default-v8.cpu_profiler",
        "v8.execute",
        "blink.user_timing",
        "loading",
      ],
    },
  })
  await sleep(TRACE_MS)
  await cdp.send("Tracing.end")
  const handle = await complete
  writeFileSync(path, "")
  for (let eof = false; !eof;) {
    const chunk = await cdp.send("IO.read", { handle })
    appendFileSync(path, chunk.base64Encoded ? Buffer.from(chunk.data, "base64") : chunk.data)
    eof = chunk.eof
  }
  await cdp.send("IO.close", { handle })
}

// Apart from the measures, since recording a trace costs CPU.
export const recordTraces = async (
  versions: ReadonlyArray<Version>,
  dir: string,
  step: Step,
): Promise<ReadonlyArray<string>> => {
  step("sessions: recording the traces")
  const files: string[] = []
  const apps = await launchAll(versions)
  try {
    for (const scenario of scenarios) {
      for (const app of apps) {
        const file = join(dir, traceFile(app.version, scenario))
        await duringScenario(app, scenario, () => recordTrace(app, file))
        files.push(file)
      }
    }
  } finally {
    await closeAll(apps)
  }
  return files
}
