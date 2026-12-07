import { expect, test } from "@playwright/test"
import { launchPackagedApp, makeTempDir } from "./launch-app.ts"
import { startSession } from "./session-helpers.ts"

// The WebGL renderer draws on a canvas, so the tab's title, which follows the foreground process, is what the test reads.
test("a terminal opened beside the chat runs what the user types in the packaged app", async () => {
  const app = await launchPackagedApp(makeTempDir("user-data"))
  try {
    const window = await startSession(app)
    await window.getByRole("button", { name: "Terminal", exact: true }).click()
    const views = window.getByRole("tablist", { name: "Open files" })
    await expect(views.getByRole("tab", { selected: true })).toBeVisible()

    await window.locator(".xterm").click()
    await window.keyboard.type("sleep 30\n")

    await expect(views.getByRole("tab", { name: /sleep/ })).toBeVisible({ timeout: 15_000 })
  } finally {
    await app.close()
  }
})
