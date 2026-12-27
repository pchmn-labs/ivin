import { execFile, execFileSync } from "node:child_process"
import { join } from "node:path"
import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, desktopDir, newSession, openProject } from "../app.ts"

const cli = join(desktopDir, "../cli/dist/ivin.js")

const report = `The order list now renders an empty state, see \`src/orders/empty.tsx\`.

The user should decide:

1. The text of the empty state. I wrote "No orders yet".
2. Whether it links to the import page. It does not for now.

The page was checked with no orders and with one.`

const run = async (shot: Shot) => {
  const { app, window, repo, sidebar, shoot } = shot
  await openProject(shot)
  // Its background task keeps the agent at work, so a message it sends asks an approval.
  await sendMessage(window, "Start the dev server")
  await window
    .getByTestId("transcript")
    .getByText(/^Every order route answers 200/)
    .waitFor()
  await newSession(window)
  await sendMessage(window, "Fix the empty order page")
  await window
    .getByTestId("transcript")
    .getByText(/^Worked for .* tool calls/)
    .waitFor()
  const home = await app.evaluate(() => process.env["IVIN_HOME"] as string)
  const env = { ...process.env, IVIN_SOCKET: join(home, "run", "ivin.sock"), IVIN_SESSION_ID: "" }
  const idOf = (title: string) =>
    execFileSync("node", [cli, "session", "list", "--project", repo], { env, encoding: "utf8" })
      .split("\n")
      .find((line) => line.endsWith(title))!
      .split(" ")[0]!
  const from = idOf("Start the dev server")
  const to = idOf("Fix the empty order page")
  // Waits for the approval in the sending session, so it runs beside the window's steps.
  const sent = new Promise((resolve) =>
    execFile(
      "node",
      [cli, "session", "send", to, report],
      { env: { ...env, IVIN_SESSION_ID: from } },
      resolve,
    ),
  )
  await sidebar.getByText("Start the dev server").first().click()
  await window.getByText(/^Send a message to the session/).waitFor()
  await shoot("send-approval")
  await window.getByRole("radio", { name: "Allow for this session" }).focus()
  await window.keyboard.press("Enter")
  await sent
  await sidebar.getByText("Fix the empty order page").first().click()
  const head = window.getByRole("button", { name: "Message from Start the dev server" })
  // The agent's questions take most of the window, so the message is scrolled up by them.
  await head.evaluate((element) => element.scrollIntoView({ block: "center" }))
  await shoot("exchange")
  await head.click()
  await shoot("unfolded")
  await window.getByRole("button", { name: "Details" }).click()
  await window.getByText("The page was checked with no orders and with one.").waitFor()
  await shoot("details")
}

export const sessionMessages: Scenario = { name: "session-messages", run }
