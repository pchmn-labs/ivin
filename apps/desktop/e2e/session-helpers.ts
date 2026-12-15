import { demoAnswer } from "@ivin/harness"
import { expect, type ElectronApplication, type Page } from "@playwright/test"
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { makeTempDir } from "./launch-app.ts"

// `prepare` runs on the empty project folder before the app opens it.
export const startSession = async (
  app: ElectronApplication,
  prepare?: (projectDir: string) => void,
): Promise<Page> => {
  const projectDir = join(makeTempDir("projects"), "my-project")
  mkdirSync(projectDir)
  prepare?.(projectDir)
  const window = await app.firstWindow()
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
  }, projectDir)
  await window.getByRole("button", { name: "Open folder…" }).click()
  await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click()
  await expect(window.getByTestId("project-name")).toHaveText("my-project")
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  return window
}

export const sendMessage = async (window: Page, text: string): Promise<void> => {
  const box = window.getByRole("textbox", { name: "Message" })
  await box.fill(text)
  await box.press("Enter")
}

// A new session is already Idle before its first turn starts, so Idle alone proves nothing.
export const untilScriptedTurnEnds = async (window: Page): Promise<void> => {
  await expect(window.getByTestId("transcript-item").filter({ hasText: demoAnswer })).toHaveCount(1)
  await expect(window.getByTestId("tab").getByText("Idle")).toBeAttached()
}
