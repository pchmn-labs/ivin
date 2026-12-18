import { useEffect, useRef, useState } from "react"

export type AppState = "stopped" | "installing" | "starting" | "running" | "failed" | "untrusted"
export type Display = "page" | "window" | "background"

export interface MiniApp {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly scope: "project" | "user"
  readonly display: Display
  readonly permissions: ReadonlyArray<string>
  readonly state: AppState
  readonly port: number | null
  readonly restarts: number
  // The session whose working folder an edit-mode run comes from.
  readonly editFrom: string | null
  readonly changed: boolean
  readonly output: ReadonlyArray<string>
}

export interface SessionRef {
  readonly id: string
  readonly title: string
  readonly folder: string
  readonly status: "working" | "waiting" | "idle"
}

export const SESSIONS: ReadonlyArray<SessionRef> = [
  {
    id: "s1",
    title: "Add a restart button to the pods dashboard",
    folder: "ivin-worktrees/pods-restart",
    status: "working",
  },
  {
    id: "s2",
    title: "Show failed deploys first",
    folder: "ivin-worktrees/failed-deploys-first",
    status: "waiting",
  },
  { id: "s3", title: "Sweep GitHub citations once at startup", folder: "ivin", status: "idle" },
]

export const PERMISSION_WORDS: Record<string, string> = {
  notify: "Show a notification in ivin",
  "composer.propose": "Put a message in a session's composer, for you to send",
  "sessions.list": "Read this project's sessions and their status",
}

const INITIAL: ReadonlyArray<MiniApp> = [
  {
    id: "pods",
    name: "Cluster pods",
    description: "The staging cluster's pods, their restarts and their last logs.",
    scope: "project",
    display: "page",
    permissions: ["composer.propose"],
    state: "running",
    port: 52314,
    restarts: 0,
    editFrom: null,
    changed: false,
    output: [
      "> cluster-pods@0.1.0 start",
      "> node scripts/start.mjs",
      "build is newer than src, skipping vite build",
      "listening on http://127.0.0.1:52314",
      "GET /api/pods 200 41ms",
      "GET /api/pods 200 38ms",
    ],
  },
  {
    id: "deploys",
    name: "Deploy log",
    description: "Every deploy of the last week, from the CI's API.",
    scope: "project",
    display: "page",
    permissions: ["notify"],
    state: "failed",
    port: null,
    restarts: 3,
    editFrom: null,
    changed: false,
    output: [
      "> deploy-log@0.1.0 start",
      "> node scripts/start.mjs",
      "listening on http://127.0.0.1:52388",
      "TypeError: Cannot read properties of undefined (reading 'token')",
      "    at readConfig (file:///…/.ivin/apps/deploy-log/server/config.ts:12:28)",
      "    at main (file:///…/.ivin/apps/deploy-log/server/index.ts:8:17)",
      "process exited with code 1, restart 3 of 3",
    ],
  },
  {
    id: "flags",
    name: "Feature flags",
    description: "Turn the staging flags on and off, and see who changed them.",
    scope: "project",
    display: "page",
    permissions: ["sessions.list", "composer.propose"],
    state: "untrusted",
    port: null,
    restarts: 0,
    editFrom: null,
    changed: true,
    output: [],
  },
  {
    id: "bundle",
    name: "Bundle size",
    description: "The size of each chunk of the last build, against main.",
    scope: "project",
    display: "window",
    permissions: [],
    state: "stopped",
    port: null,
    restarts: 0,
    editFrom: null,
    changed: false,
    output: [],
  },
  {
    id: "signups",
    name: "Sign-ups watch",
    description: "Tells you when a new team signs up.",
    scope: "user",
    display: "background",
    permissions: ["notify"],
    state: "running",
    port: 52290,
    restarts: 0,
    editFrom: null,
    changed: false,
    output: [
      "> signups-watch@0.2.1 start",
      "listening on http://127.0.0.1:52290",
      "polling every 60s",
      "3 new sign-ups since 09:12",
    ],
  },
]

const ts = () => new Date().toTimeString().slice(0, 8)

export function useMiniApps() {
  const [apps, setApps] = useState<ReadonlyArray<MiniApp>>(INITIAL)
  const current = useRef(apps)
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([])
  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer)
    },
    [],
  )

  const patch = (id: string, change: (app: MiniApp) => Partial<MiniApp>) => {
    current.current = current.current.map((app) => (app.id === id ? { ...app, ...change(app) } : app))
    setApps(current.current)
  }
  const get = (id: string) => current.current.find((app) => app.id === id)!
  const later = (ms: number, run: () => void) => timers.current.push(setTimeout(run, ms))
  const log = (app: MiniApp, ...lines: ReadonlyArray<string>) => [...app.output, ...lines]

  const start = (id: string, editFrom: string | null = null) => {
    if (get(id).state === "untrusted") return
    const folder = editFrom === null ? "ivin" : SESSIONS.find((s) => s.id === editFrom)!.folder
    patch(id, (a) => ({
      state: "installing",
      editFrom,
      restarts: 0,
      output: log(a, `[${ts()}] pnpm install in ${folder}/.ivin/apps/${id}`),
    }))
    later(700, () =>
      patch(id, (a) => ({
        state: "starting",
        output: log(a, "Lockfile is up to date, resolution step is skipped", "Done in 1.2s"),
      })),
    )
    if (id === "deploys" && editFrom === null) {
      later(1500, () =>
        patch(id, (a) => ({
          restarts: 1,
          output: log(a, "TypeError: Cannot read properties of undefined (reading 'token')", "process exited with code 1, restart 1 of 3"),
        })),
      )
      later(2200, () => patch(id, (a) => ({ restarts: 2, output: log(a, "process exited with code 1, restart 2 of 3") })))
      later(2900, () =>
        patch(id, (a) => ({ state: "failed", restarts: 3, output: log(a, "process exited with code 1, restart 3 of 3") })),
      )
      return
    }
    const port = 52000 + Math.floor(Math.random() * 900)
    later(1500, () =>
      patch(id, (a) => ({
        state: "running",
        port,
        output: log(
          a,
          editFrom === null ? "> node scripts/start.mjs" : "> vite --port $PORT",
          `listening on http://127.0.0.1:${port}`,
        ),
      })),
    )
  }

  const stop = (id: string) =>
    patch(id, (a) => ({ state: "stopped", port: null, editFrom: null, output: log(a, `[${ts()}] stopped`) }))

  const restart = (id: string) => {
    const from = get(id).editFrom
    stop(id)
    later(150, () => start(id, from))
  }

  const trust = (id: string) => patch(id, () => ({ state: "stopped", changed: false }))

  return { apps, start, stop, restart, trust, get }
}

export type Model = ReturnType<typeof useMiniApps>

export const STATE_WORDS: Record<AppState, string> = {
  stopped: "Stopped",
  installing: "Installing",
  starting: "Starting",
  running: "Running",
  failed: "Failed",
  untrusted: "Waiting for trust",
}

export function stateLine(app: MiniApp): string {
  if (app.state === "running") return app.editFrom === null ? `Running on :${app.port}` : `Editing on :${app.port}`
  if (app.state === "failed") return `Failed after ${app.restarts} restarts`
  if (app.state === "starting" && app.restarts > 0) return `Restarting, ${app.restarts} of 3`
  if (app.state === "untrusted") return app.changed ? "Changed since you trusted it" : "Not trusted yet"
  return STATE_WORDS[app.state]
}

export const isBusy = (app: MiniApp) => app.state === "installing" || app.state === "starting"
export const isUp = (app: MiniApp) => app.state === "running" || isBusy(app)
