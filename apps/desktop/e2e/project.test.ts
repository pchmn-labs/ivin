import { expect, test } from "@playwright/test"
import { existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { launchPackagedApp, makeTempDir } from "./launch-app.ts"

test("a picked folder is shown by name, reopened after a relaunch, and stored in the user data folder", async () => {
  const userDataDir = makeTempDir("user-data")
  const projectDir = join(makeTempDir("projects"), "my-project")
  mkdirSync(projectDir)

  const first = await launchPackagedApp(userDataDir)
  try {
    const window = await first.firstWindow()
    await expect(window.getByTestId("project-name")).toHaveCount(0)
    await expect(window.getByText("No project open")).toBeVisible()

    await first.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
    }, projectDir)
    await window.getByRole("button", { name: "Open folder…" }).click()
    await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click()
    await expect(window.getByTestId("project-name")).toHaveText("my-project")
  } finally {
    await first.close()
  }

  expect(existsSync(join(userDataDir, "ivin.db"))).toBe(true)

  const second = await launchPackagedApp(userDataDir)
  try {
    const window = await second.firstWindow()
    await expect(window.getByTestId("project-name")).toHaveText("my-project")
  } finally {
    await second.close()
  }
})

test("two projects each with a session are back with their tabs after a relaunch", async () => {
  const userDataDir = makeTempDir("user-data")
  const root = makeTempDir("projects")
  const names = ["first-project", "second-project"]
  for (const name of names) mkdirSync(join(root, name))

  const first = await launchPackagedApp(userDataDir)
  try {
    const window = await first.firstWindow()
    for (const name of names) {
      await first.evaluate(
        ({ dialog }, path) => {
          dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
        },
        join(root, name),
      )
      await window.getByRole("button", { name: "Open folder…" }).click()
      await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click()
      await expect(window.getByRole("button", { name, exact: true })).toHaveAttribute(
        "aria-current",
        "true",
      )
      await window
        .getByRole("main")
        .getByRole("button", { name: "New session", exact: true })
        .first()
        .click()
      await expect(window.getByRole("tablist", { name: "Open tabs" }).getByRole("tab")).toHaveCount(
        1,
      )
    }
  } finally {
    await first.close()
  }

  const second = await launchPackagedApp(userDataDir)
  try {
    const window = await second.firstWindow()
    await expect(window.getByRole("button", { name: names[1]!, exact: true })).toHaveAttribute(
      "aria-current",
      "true",
    )
    await expect(window.getByTestId("project-name")).toHaveText(names[1]!)
    await expect(window.getByRole("tablist", { name: "Open tabs" }).getByRole("tab")).toHaveCount(1)
    await window.getByRole("button", { name: names[0]!, exact: true }).click()
    await expect(window.getByTestId("project-name")).toHaveText(names[0]!)
    await expect(window.getByRole("tablist", { name: "Open tabs" }).getByRole("tab")).toHaveCount(1)
    await expect(window.getByTestId("session-item")).toHaveCount(1)
  } finally {
    await second.close()
  }
})

test("a first launch shows the onboarding, and once skipped a relaunch opens on the screen with no project", async () => {
  const userDataDir = makeTempDir("user-data")

  const first = await launchPackagedApp(userDataDir, { onboarding: true })
  try {
    const window = await first.firstWindow()
    await expect(window.getByRole("heading", { name: "Your agent" })).toBeVisible()
    await window.getByRole("button", { name: "Skip setup" }).click()
    await expect(window.getByText("No project open")).toBeVisible()
  } finally {
    await first.close()
  }

  const second = await launchPackagedApp(userDataDir, { onboarding: true })
  try {
    const window = await second.firstWindow()
    await expect(window.getByText("No project open")).toBeVisible()
    await expect(window.getByRole("button", { name: "Skip setup" })).toHaveCount(0)
  } finally {
    await second.close()
  }
})
