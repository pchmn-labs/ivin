import {
  _electron as electron,
  type CDPSession,
  type ElectronApplication,
  type Page,
} from "@playwright/test"
import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { VersionName } from "./compare.ts"

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export interface Version {
  readonly name: VersionName
  // Holds the folders of one launch: home, data, ivin and projects.
  readonly profile: string
  // What `profile` is put back to before each launch.
  readonly savedProfile: string
  readonly app: string
  readonly agents: string
}

export const databaseFile = (version: Version) => join(version.profile, "data/ivin.db")
const agentLog = (version: Version) => join(version.profile, "agents.log")

// Holds the time at which the agents start the stream of this id.
export const goFile = (version: Version, id: number) => `${agentLog(version)}.go-${id}`

export interface AgentEvent {
  readonly name: string
  readonly event: string
  readonly at: number
}

export const agentEvents = (version: Version): ReadonlyArray<AgentEvent> =>
  readFileSync(agentLog(version), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as AgentEvent)

export const makeFakeAgents = (dir: string): void => {
  mkdirSync(dir)
  const script = fileURLToPath(new URL("fake-agent.cjs", import.meta.url))
  for (const name of ["claude", "opencode", "agy"]) {
    const command = join(dir, name)
    writeFileSync(command, `#!/bin/sh\nexec "${process.execPath}" "${script}" ${name} "$@"\n`)
    chmodSync(command, 0o755)
  }
}

export const restoreProfile = (version: Version): void => {
  rmSync(version.profile, { recursive: true, force: true })
  execFileSync("cp", ["-Rc", version.savedProfile, version.profile])
}

export const saveProfile = (version: Version): void => {
  rmSync(version.savedProfile, { recursive: true, force: true })
  // A socket cannot be copied, and the app makes a new one.
  rmSync(join(version.profile, "ivin/run"), { recursive: true, force: true })
  execFileSync("cp", ["-Rc", version.profile, version.savedProfile])
}

const appEnv = (version: Version, everyHarness: boolean): Record<string, string> => {
  // No node, gh or installed agent: the app finds only the fake agents and macOS's own tools.
  const path = `${version.agents}:/usr/bin:/bin:/usr/sbin:/sbin`
  const home = join(version.profile, "home")
  // The app reads the PATH of a login shell, where /etc/zprofile adds folders of its own.
  writeFileSync(join(home, ".zprofile"), `export PATH="${path}"\n`)
  const inherited = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && /^(LANG|LC_.*|TMPDIR|USER|LOGNAME|__CF.*)$/.test(entry[0]),
  )
  return {
    ...Object.fromEntries(inherited),
    HOME: home,
    SHELL: "/bin/zsh",
    PATH: path,
    CLAUDE_CONFIG_DIR: join(home, ".claude"),
    IVIN_HOME: join(version.profile, "ivin"),
    IVIN_BACKGROUND: "1",
    IVIN_SKIP_ONBOARDING: "1",
    IVIN_BENCH_AGENT_LOG: agentLog(version),
    ...(!everyHarness && { IVIN_HARNESS: "claude" }),
  }
}

export interface LaunchOptions {
  // True starts every harness, as a user's launch does; otherwise only the fake Claude Code runs.
  readonly everyHarness?: boolean
}

export type RendererMetrics = Readonly<Record<string, number>>

export class BenchApp {
  readonly version: Version
  readonly electronApp: ElectronApplication
  readonly window: Page
  readonly launchedAt: number
  readonly pid: number
  readonly cdp: CDPSession

  private constructor(
    version: Version,
    electronApp: ElectronApplication,
    window: Page,
    launchedAt: number,
    cdp: CDPSession,
  ) {
    this.version = version
    this.electronApp = electronApp
    this.window = window
    this.launchedAt = launchedAt
    this.pid = electronApp.process().pid!
    this.cdp = cdp
  }

  static async launch(version: Version, options: LaunchOptions = {}): Promise<BenchApp> {
    writeFileSync(agentLog(version), "")
    const env = appEnv(version, options.everyHarness === true)
    const launchedAt = Date.now()
    const app = await electron.launch({
      executablePath: join(version.app, "Contents/MacOS/ivin"),
      args: [`--user-data-dir=${join(version.profile, "data")}`],
      env,
    })
    const window = await app.firstWindow()
    window.setDefaultTimeout(30_000)
    const cdp = await window.context().newCDPSession(window)
    await cdp.send("Performance.enable")
    return new BenchApp(version, app, window, launchedAt, cdp)
  }

  async close(): Promise<void> {
    await this.electronApp.close()
  }

  get tabs() {
    return this.window.getByRole("tablist", { name: "Open tabs" }).getByRole("tab")
  }

  async rendererMetrics(): Promise<RendererMetrics> {
    const { metrics } = await this.cdp.send("Performance.getMetrics")
    return Object.fromEntries(metrics.map(({ name, value }) => [name, value]))
  }

  async openProject(name: string): Promise<void> {
    const dir = join(this.version.profile, "projects", name)
    mkdirSync(join(dir, "src"), { recursive: true })
    for (let i = 0; i < 50; i++) writeFileSync(join(dir, `src/file-${i}.ts`), "export {}\n")
    execFileSync("git", ["init", "-q", dir])
    await this.electronApp.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
    }, dir)
    await this.window.getByRole("button", { name: "Open folder…" }).click()
    await this.window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click()
    await this.window
      .getByTestId("project-name")
      .filter({ hasText: new RegExp(`^${name}$`) })
      .waitFor()
  }

  async closeProject(name: string): Promise<void> {
    await this.window.getByRole("button", { name: "Project actions" }).click()
    await this.window.getByRole("menuitem", { name: `Close ${name}` }).click()
    await this.window
      .getByTestId("project-name")
      .filter({ hasText: new RegExp(`^${name}$`) })
      .waitFor({ state: "detached" })
  }

  // The first session of a project opens from its empty page, the next ones from the tab bar.
  async startSession(message: string): Promise<void> {
    const open = await this.tabs.count()
    const button = { name: "New session", exact: true }
    if (open === 0) {
      await this.window.getByRole("main").getByRole("button", button).first().click()
    } else await this.window.getByRole("button", button).last().click()
    await this.tabs.nth(open).waitFor()
    await this.send(message)
  }

  async openSession(message: string, answer = `echo: ${message}`): Promise<void> {
    await this.startSession(message)
    await this.window.getByRole("main").getByText(answer, { exact: true }).first().waitFor()
  }

  async send(message: string): Promise<void> {
    const box = this.window.getByRole("textbox", { name: "Message" })
    await box.fill(message)
    await box.press("Enter")
  }

  // Clicks in the page, where the time does not include Playwright's own checks.
  selectTab(index: number): Promise<number> {
    return this.window.evaluate(async (i) => {
      const tab = document.querySelectorAll<HTMLElement>(
        '[role=tablist][aria-label="Open tabs"] [role=tab]',
      )[i]!
      const frame = () => new Promise(requestAnimationFrame)
      const start = performance.now()
      tab.scrollIntoView()
      tab.click()
      while (tab.getAttribute("aria-selected") !== "true") {
        if (performance.now() - start > 10_000) throw new Error(`Tab ${i} was not selected`)
        await frame()
      }
      // The second frame starts once the first one is painted.
      await frame()
      await frame()
      return performance.now() - start
    }, index)
  }
}

export const withApp = async <A>(
  version: Version,
  options: LaunchOptions,
  use: (app: BenchApp) => Promise<A>,
): Promise<A> => {
  const app = await BenchApp.launch(version, options)
  try {
    return await use(app)
  } finally {
    await app.close()
  }
}
