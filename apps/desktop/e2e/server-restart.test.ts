import { expect, test } from "@playwright/test"
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { join } from "node:path"
import { launchPackagedApp, makeTempDir } from "./launch-app.ts"
import { descendantsOf } from "./processes.ts"
import { startSession } from "./session-helpers.ts"

const restartingMessage = "ivin's server stopped. Restarting it…"

test("a server that is killed restarts, and the window keeps the composer's draft", async () => {
  const app = await launchPackagedApp(makeTempDir("user-data"))
  try {
    const window = await startSession(app)
    const box = window.getByRole("textbox", { name: "Message" })
    await box.fill("a draft the restart must keep")
    // The message lasts as long as the restart: record that it showed instead of racing it.
    await window.evaluate((message) => {
      const seen = { restarting: false }
      Object.assign(window, { serverMessageSeen: seen })
      new MutationObserver(() => {
        if (document.body.textContent?.includes(message)) seen.restarting = true
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    }, restartingMessage)

    const [server] = descendantsOf(app.process().pid!).filter((proc) =>
      proc.command.includes("node.mojom.NodeService"),
    )
    process.kill(server!.pid, "SIGKILL")

    await expect
      .poll(() =>
        window.evaluate(
          () =>
            (window as unknown as { serverMessageSeen: { restarting: boolean } }).serverMessageSeen
              .restarting,
        ),
      )
      .toBe(true)
    await expect(window.getByRole("alert")).toHaveCount(0)
    await expect(box).toHaveText("a draft the restart must keep")

    await box.press("Enter")
    await expect(
      window.getByTestId("transcript-item").filter({ hasText: "a draft the restart must keep" }),
    ).toHaveCount(1)
  } finally {
    await app.close()
  }
})

test("a database that cannot be opened is shown, and can be moved aside to start fresh", async () => {
  const userDataDir = makeTempDir("user-data")
  const database = join(userDataDir, "ivin.db")
  writeFileSync(database, "this is not a database\n".repeat(400))
  const app = await launchPackagedApp(userDataDir)
  try {
    const window = await app.firstWindow()
    const logPath = join(userDataDir, ".ivin", "logs", "ivin.log")
    const alert = window.getByRole("alert")
    await expect(alert).toContainText("ivin's database file is damaged and cannot be opened")
    await expect(alert).toContainText(`Its log is at ${logPath}.`)
    expect(readFileSync(logPath, "utf8")).not.toBe("")

    await alert.getByRole("button", { name: "Move it aside and start fresh" }).click()

    await expect(window.getByRole("button", { name: "Open folder…" })).toBeVisible()
    await expect(window.getByRole("alert")).toHaveCount(0)
    expect(readdirSync(userDataDir).some((name) => name.startsWith("ivin.db.corrupt-"))).toBe(true)
  } finally {
    await app.close()
  }
})

test("a database from a newer ivin is shown with no button to move it aside", async () => {
  const userDataDir = makeTempDir("user-data")
  const db = new DatabaseSync(join(userDataDir, "ivin.db"))
  db.exec(
    "CREATE TABLE migrations (version INTEGER PRIMARY KEY); INSERT INTO migrations VALUES (9999)",
  )
  db.close()
  const app = await launchPackagedApp(userDataDir)
  try {
    const window = await app.firstWindow()
    const alert = window.getByRole("alert")
    await expect(alert).toContainText("written by a newer version of ivin")
    await expect(alert.getByRole("button", { name: "Move it aside and start fresh" })).toHaveCount(
      0,
    )
    await expect(alert.getByRole("button", { name: "Retry" })).toHaveCount(0)
    await expect(alert.getByRole("button", { name: "Restart" })).toBeVisible()
  } finally {
    await app.close()
  }
})
