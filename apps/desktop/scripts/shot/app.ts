import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from "@playwright/test"
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { makeTempDir } from "../../e2e/launch-app.ts"
import { sendMessage } from "../../e2e/session-helpers.ts"
import { makeRepo } from "./repo.ts"

export const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "../..")
export const outDir = join(desktopDir, "shots")
export const mod = process.platform === "darwin" ? "Meta" : "Control"

export interface Shot {
  readonly app: ElectronApplication
  readonly window: Page
  readonly repo: string
  readonly sidebar: Locator
  readonly box: Locator
  readonly sheet: Locator
  readonly shoot: (name: string) => Promise<void>
  // Saves a PNG the scenario made itself, such as one that adds the views a window capture leaves out.
  readonly saveImage: (name: string, png: Buffer) => void
}

export interface Scenario {
  readonly name: string
  // Plays the first launch itself, where every other scenario starts on a session of a trusted project.
  readonly firstLaunch?: boolean
  // Runs this program as `claude`, in place of the scripted harness.
  readonly fakeClaude?: string
  readonly run: (shot: Shot) => Promise<void>
}

// Waits out the transitions a click or a hover started; a spinner never ends, and a scroll-driven fade runs as long as its scroller.
export const settle = (window: Page) =>
  window.evaluate(async () => {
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

export const launch = async (scenario: Scenario, written: string[]) => {
  const fakeGh = makeTempDir("gh")
  copyFileSync(join(desktopDir, "scripts/fake-gh-references.cjs"), join(fakeGh, "gh"))
  chmodSync(join(fakeGh, "gh"), 0o755)
  const { fakeClaude } = scenario
  if (fakeClaude !== undefined) writeFileSync(join(fakeGh, "claude"), fakeClaude, { mode: 0o755 })
  const userDataDir = makeTempDir("user-data")
  // Short, so the CLI socket in it fits the 104 bytes of a Unix socket path on macOS; outside the run's
  // temporary folder, so it is removed on its own.
  const ivinHome = mkdtempSync("/tmp/ivin-home-")
  process.once("exit", () => rmSync(ivinHome, { recursive: true, force: true }))
  const app = await electron.launch({
    args: [join(desktopDir, "dist/main.js"), `--user-data-dir=${userDataDir}`],
    env: {
      ...process.env,
      IVIN_HOME: ivinHome,
      IVIN_BACKGROUND: "1",
      ...(fakeClaude === undefined
        ? { IVIN_HARNESS: "scripted-shot" }
        : // ivin installs its skills there: never in the real ~/.claude.
          { IVIN_HARNESS: "claude", CLAUDE_CONFIG_DIR: makeTempDir("claude") }),
      ...(scenario.firstLaunch === true ? {} : { IVIN_SKIP_ONBOARDING: "1" }),
      PATH: `${fakeGh}:${process.env.PATH ?? ""}`,
    },
  })
  const repo = join(makeTempDir("projects"), "my-project")
  mkdirSync(repo)
  makeRepo(repo)
  const window = await app.firstWindow()
  let count = 0
  const shot: Shot = {
    app,
    window,
    repo,
    sidebar: window.getByRole("complementary"),
    box: window.getByRole("textbox", { name: "Message" }),
    sheet: window.getByTestId("completion-sheet"),
    shoot: async (name) => {
      count++
      const path = join(outDir, `${scenario.name}-${String(count).padStart(2, "0")}-${name}.png`)
      await settle(window)
      await window.screenshot({ path })
      written.push(path)
    },
    saveImage: (name, png) => {
      count++
      const path = join(outDir, `${scenario.name}-${String(count).padStart(2, "0")}-${name}.png`)
      writeFileSync(path, png)
      written.push(path)
    },
  }
  return shot
}

export const stubOpenDialog = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] })
  }, path)

export const newSession = async (window: Page) => {
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  // A message typed before the new session's composer shows goes to no session.
  await window.getByRole("heading", { name: /^What should we work on/ }).waitFor()
}

// Opens the repository, trusts its plugin and leaves a new session on screen.
export const openProject = async ({ app, window, repo }: Shot) => {
  await stubOpenDialog(app, repo)
  await window.getByRole("button", { name: "Open folder…" }).click()
  await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click()
  await window.getByTestId("project-name").getByText("my-project").waitFor()
  await newSession(window)
  await window.getByRole("button", { name: "Review" }).click()
  await window.getByRole("button", { name: "Trust this version" }).click()
  await window.getByRole("button", { name: "Trust this version" }).waitFor({ state: "detached" })
}

// The first message of a session, which names its tab and gets the short scripted answer.
export const askHowManyFiles = async (window: Page) => {
  await sendMessage(window, "How many files are there?")
  await window
    .getByTestId("transcript")
    .getByText(/^The scripted answer/)
    .waitFor()
}

export const closeTab = async (window: Page, title: string) => {
  const tab = window.getByTestId("tab").filter({ hasText: title }).first()
  await tab.hover()
  await tab.getByRole("button", { name: `Close ${title}`, includeHidden: true }).click()
}

export const openSettings = async (window: Page) => {
  await window.keyboard.press(`${mod}+Comma`)
  const sections = window.getByRole("navigation", { name: "Settings sections" })
  await sections.waitFor()
  return sections
}

// Only a packaged build checks for updates, so main sends the window the states it would.
export const sendUpdateState = (app: ElectronApplication, state: object) =>
  app.evaluate(({ BrowserWindow }, update) => {
    for (const win of BrowserWindow.getAllWindows())
      win.webContents.send("ivin:update:state", update)
  }, state)

export const readyRelease = {
  kind: "ready",
  current: "0.3.2",
  version: "0.4.0",
  notes:
    "### Features\n\n- show a session whose agent runs background tasks as in background\n- resize the files card and show file icons in its tabs\n\n### Fixes\n\n- keep a running step's calls where the user wheeled up",
  url: "https://github.com/pchmn-labs/ivin/releases/tag/v0.4.0",
}

// A pasted screenshot: a terminal with a failing test, drawn in the window.
export const pasteScreenshot = (box: Locator) =>
  box.evaluate(
    (field) =>
      new Promise<void>((resolve) => {
        const canvas = document.createElement("canvas")
        canvas.width = 960
        canvas.height = 540
        const g = canvas.getContext("2d")!
        g.fillStyle = "#14181b"
        g.fillRect(0, 0, 960, 540)
        g.font = "20px Menlo, monospace"
        const lines: Array<[string, string]> = [
          ["#9aa5ad", "$ pnpm test src/orders"],
          ["#61c554", "✓ src/orders/total.test.ts (6)"],
          ["#e5533b", "✗ src/orders/list.test.ts > lists an empty page"],
          ["#e5533b", "  TypeError: Cannot read properties of undefined (reading 'map')"],
          ["#7d8a93", "    at OrderList (src/orders/list.tsx:18:22)"],
        ]
        lines.forEach(([colour, text], i) => {
          g.fillStyle = colour
          g.fillText(text, 32, 60 + i * 40)
        })
        canvas.toBlob((blob) => {
          const data = new DataTransfer()
          data.items.add(new File([blob!], "Screenshot.png", { type: "image/png" }))
          field.dispatchEvent(
            new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
          )
          resolve()
        })
      }),
  )

// The virtual list draws only the rows near the view, so a row above it is reached by scrolling.
export const scrollUpTo = async (window: Page, target: Locator) => {
  const transcript = window.getByTestId("transcript")
  await transcript.hover()
  const inView = async () => {
    const [box, view] = await Promise.all([
      target.boundingBox({ timeout: 100 }).catch(() => null),
      transcript.boundingBox(),
    ])
    return (
      box !== null && view !== null && box.y >= view.y && box.y + box.height <= view.y + view.height
    )
  }
  for (let wheel = 0; !(await inView()); wheel++) {
    if (wheel === 50) throw new Error("The transcript never scrolled up to its target")
    await window.mouse.wheel(0, -200)
  }
}

// A session asking for approval, so the working panel and a tab's close show a running agent.
export const startRunningSession = async (window: Page) => {
  await askHowManyFiles(window)
  await sendMessage(window, "Run the tests")
  await window.getByText("Approval needed").waitFor()
}
