import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { databaseFile, saveProfile, sleep, withApp, type Version } from "./bench-app.ts"

const LONG_TRANSCRIPT_EVENTS = 30_000
const MEDIUM_TRANSCRIPT_EVENTS = 2_000

export const longSession = `fill ${LONG_TRANSCRIPT_EVENTS}`
export const mediumSession = `fill ${MEDIUM_TRANSCRIPT_EVENTS}`
export const filled = (message: string) => message.replace("fill", "BENCH FILLED")

const files: Record<string, string> = {
  // An older version would otherwise download the latest release while it is measured, then replace itself.
  "ivin/settings.json": JSON.stringify({ updates: { automaticCheck: false } }),
  "ivin/plugins/bench/package.json": JSON.stringify({
    name: "bench",
    ivin: { id: "bench", ui: "src/ui.tsx", server: "src/server.ts" },
  }),
  "ivin/plugins/bench/src/ui.tsx": `import { defineUi } from "@ivin/plugin-api/ui"
export const activate = defineUi((ctx) => ctx.slots.add("sidebar.bottom", () => <span>bench plugin</span>))
`,
  "ivin/plugins/bench/src/server.ts": `import { defineServer } from "@ivin/plugin-api/server"
export const activate = defineServer(() => {})
`,
  "ivin/apps/bench/app.json": JSON.stringify({
    name: "Bench",
    start: "node server.js",
    display: "background",
  }),
  "ivin/apps/bench/package.json": JSON.stringify({ name: "bench-app", private: true }),
  "ivin/apps/bench/server.js":
    'require("node:http").createServer((_, response) => response.end("ok")).listen(process.env.PORT)\n',
}

const checkLongTranscript = (version: Version): void => {
  const db = new DatabaseSync(databaseFile(version), { readOnly: true })
  try {
    const row = db
      .prepare(
        "SELECT COUNT(*) AS events FROM transcript_events GROUP BY session_id ORDER BY 1 DESC",
      )
      .get() as { events: number } | undefined
    if ((row?.events ?? 0) < LONG_TRANSCRIPT_EVENTS) {
      throw new Error(`The long transcript of "${version.name}" holds ${row?.events ?? 0} events`)
    }
  } finally {
    db.close()
  }
}

// Each version fills its own database, since the two may not have the same migrations.
export const generateProfile = async (version: Version): Promise<void> => {
  for (const folder of ["home", "data", "ivin", "projects"]) {
    mkdirSync(join(version.profile, folder), { recursive: true })
  }
  for (const [path, text] of Object.entries(files)) {
    const file = join(version.profile, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  await withApp(version, {}, async (app) => {
    app.window.setDefaultTimeout(60_000)
    for (const project of ["one", "two", "three"]) {
      await app.openProject(project)
      if (project === "three") await app.openSession(longSession, filled(longSession))
      await app.openSession(mediumSession, filled(mediumSession))
      await app.openSession(`hello ${project}`)
    }
    // The sidebar shows a user plugin only once it is compiled.
    await app.window.getByText("bench plugin").waitFor()
  })
  checkLongTranscript(version)
  // SQLite's statistics are written on close, and change how the next launch runs some queries.
  await withApp(version, {}, () => sleep(3000))
  saveProfile(version)
}
