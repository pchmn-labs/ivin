import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import type { ElectronApplication } from "@playwright/test"
import { reducedCopy, runSeveral } from "../../../tools/capture/capture.ts"
import { type Scenario, launch, outDir } from "./shot/app.ts"
import { accountUsage } from "./shot/scenarios/account-usage.ts"
import { agentPage } from "./shot/scenarios/agent-page.ts"
import { agentUpdates } from "./shot/scenarios/agent-updates.ts"
import { approvals } from "./shot/scenarios/approvals.ts"
import { background } from "./shot/scenarios/background.ts"
import { browser } from "./shot/scenarios/browser.ts"
import { browserTools } from "./shot/scenarios/browser-tools.ts"
import { changes } from "./shot/scenarios/changes.ts"
import { childSession } from "./shot/scenarios/child-session.ts"
import { composer } from "./shot/scenarios/composer.ts"
import { drawings } from "./shot/scenarios/drawings.ts"
import { editor } from "./shot/scenarios/editor.ts"
import { files } from "./shot/scenarios/files.ts"
import { gitFailure } from "./shot/scenarios/git-failure.ts"
import { layout } from "./shot/scenarios/layout.ts"
import { miniApps } from "./shot/scenarios/mini-apps.ts"
import { onboarding } from "./shot/scenarios/onboarding.ts"
import { palette } from "./shot/scenarios/palette.ts"
import { questions } from "./shot/scenarios/questions.ts"
import { quotes } from "./shot/scenarios/quotes.ts"
import { server } from "./shot/scenarios/server.ts"
import { sessionMessages } from "./shot/scenarios/session-messages.ts"
import { sessions } from "./shot/scenarios/sessions.ts"
import { settings } from "./shot/scenarios/settings.ts"
import { sideColumn } from "./shot/scenarios/side-column.ts"
import { terminal } from "./shot/scenarios/terminal.ts"
import { themes } from "./shot/scenarios/themes.ts"
import { thinking } from "./shot/scenarios/thinking.ts"
import { todoList } from "./shot/scenarios/todo-list.ts"
import { transcript } from "./shot/scenarios/transcript.ts"
import { updates } from "./shot/scenarios/updates.ts"
import { usage } from "./shot/scenarios/usage.ts"
import { workingPanel } from "./shot/scenarios/working-panel.ts"
import { workspace } from "./shot/scenarios/workspace.ts"
import { worktree } from "./shot/scenarios/worktree.ts"
import { worktreesDialog } from "./shot/scenarios/worktrees-dialog.ts"

const scenarios: readonly Scenario[] = [
  onboarding,
  composer,
  accountUsage,
  palette,
  transcript,
  drawings,
  quotes,
  thinking,
  todoList,
  usage,
  questions,
  approvals,
  workingPanel,
  background,
  sessions,
  sessionMessages,
  childSession,
  files,
  changes,
  settings,
  themes,
  layout,
  updates,
  agentUpdates,
  worktree,
  worktreesDialog,
  gitFailure,
  workspace,
  sideColumn,
  terminal,
  browser,
  browserTools,
  agentPage,
  miniApps,
  editor,
  server,
]

const names = process.argv.slice(2)
const unknown = names.filter((name) => !scenarios.some((scenario) => scenario.name === name))
if (unknown.length > 0) {
  console.error(
    `No scenario named ${unknown.join(", ")}. The scenarios: ${scenarios.map((s) => s.name).join(" ")}`,
  )
  process.exit(2)
}
const chosen = names.length === 0 ? scenarios : scenarios.filter((s) => names.includes(s.name))

const smallDir = join(outDir, "small")
if (names.length === 0) rmSync(outDir, { recursive: true, force: true })
mkdirSync(smallDir, { recursive: true })
// A run keeps the captures of the scenarios it does not play.
for (const dir of [outDir, smallDir])
  for (const file of readdirSync(dir))
    if (
      chosen.some(
        (scenario) =>
          file.startsWith(`${scenario.name}-`) || file === `${scenario.name}.failed.png`,
      )
    )
      rmSync(join(dir, file))

// The apps, repositories and their data of one run, removed once it ends.
const runDir = mkdtempSync(join(tmpdir(), "ivin-shot-"))
process.env["TMPDIR"] = runDir

const close = async (app: ElectronApplication) => {
  let timer: NodeJS.Timeout | undefined
  const timedOut = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), 10_000)
  })
  const closed = app.close().then(
    () => false,
    () => true,
  )
  if (await Promise.race([closed, timedOut])) app.process().kill("SIGKILL")
  clearTimeout(timer)
}

const written: string[] = []
const failures: { name: string; error: unknown }[] = []
const play = async (scenario: Scenario) => {
  const started = Date.now()
  const shot = await launch(scenario, written)
  try {
    await scenario.run(shot)
    console.log(`✓ ${scenario.name} (${Math.round((Date.now() - started) / 1000)} s)`)
  } catch (error) {
    failures.push({ name: scenario.name, error })
    await shot.window
      .screenshot({ path: join(outDir, `${scenario.name}.failed.png`) })
      .catch(() => undefined)
    console.log(`✗ ${scenario.name}`)
  } finally {
    await close(shot.app)
  }
}

// Each scenario launches its own app, so several run at once.
await runSeveral(chosen, (scenario) =>
  play(scenario).catch((error: unknown) => {
    failures.push({ name: scenario.name, error })
  }),
)

for (const path of written.toSorted()) console.log(relative(process.cwd(), reducedCopy(path)))

for (const { name, error } of failures) {
  console.error(
    `\n✗ ${name}, its window when it failed: ${relative(process.cwd(), join(outDir, `${name}.failed.png`))}`,
  )
  console.error(error instanceof Error ? (error.stack ?? error.message) : error)
}
rmSync(runDir, { recursive: true, force: true })
if (failures.length > 0) process.exit(1)
