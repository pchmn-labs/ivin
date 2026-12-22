// Runs in its own process, so that main.ts can stop it and clean up at any time.
import { mkdirSync, readFileSync } from "node:fs"
import type { Version } from "./bench-app.ts"
import { Results, table, type GroupName } from "./compare.ts"
import { measureIdle } from "./idle.ts"
import { measureMemory } from "./memory.ts"
import { generateProfile } from "./profile.ts"
import { measureSessions, recordTraces } from "./sessions.ts"
import { measureSpeed } from "./speed.ts"
import type { Step } from "./steps.ts"
import type { AppSize } from "./versions.ts"

export interface Plan {
  readonly versions: ReadonlyArray<Version & { readonly size: AppSize }>
  readonly only: ReadonlyArray<GroupName>
  // Null when no trace was asked for.
  readonly traces: string | null
}

const MB = 1000 * 1000
const started = Date.now()
const step: Step = (text) => {
  const seconds = Math.round((Date.now() - started) / 1000)
  console.error(`[${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}] ${text}`)
}

const groups = {
  speed: measureSpeed,
  idle: measureIdle,
  sessions: measureSessions,
  memory: measureMemory,
}

const plan = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as Plan
const { versions, only, traces } = plan
const results = new Results()
const failures: string[] = []
const attempt = async (what: string, run: () => Promise<unknown>) => {
  try {
    await run()
  } catch (error) {
    failures.push(`${what}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

for (const { name, size } of versions) {
  results.add(name, "Packaged app", "MB", size.bytes / MB, true)
  results.add(name, "Packaged app, zipped", "MB", size.zipBytes / MB, true)
  results.add(name, "Files in the packaged app", "files", size.files, true)
}

step("generating a profile for each version")
await attempt("profile", async () => {
  await Promise.all(versions.map(generateProfile))
  // A failed group leaves the others their results.
  for (const name of only) await attempt(name, () => groups[name](versions, results, step))
  if (traces !== null) {
    mkdirSync(traces, { recursive: true })
    await attempt("traces", async () => {
      const files = await recordTraces(versions, traces, step)
      console.log(`\nTraces, for the Performance panel of Chrome DevTools:\n${files.join("\n")}`)
    })
  }
})

console.log(`\n${table(results.measures.values())}`)
for (const failure of failures) console.error(`\nFailed: ${failure}`)
process.exit(failures.length > 0 ? 1 : 0)
