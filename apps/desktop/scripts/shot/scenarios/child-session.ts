import { execFile, execFileSync } from "node:child_process"
import { join } from "node:path"
import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, desktopDir, openProject } from "../app.ts"

const cli = join(desktopDir, "../cli/dist/ivin.js")

const MESSAGE = `Review the commits of this branch and report the bugs you find.

- Compare the branch with origin/main.
- Check src/orders first: the empty list used to crash the page.
- Run the tests of the files you doubt, and change nothing.`

const LONG_TITLE =
  "Rewrite the orders page so an empty list, a slow server and a refused payment each say what happened and what to do next"

const run = async (shot: Shot) => {
  const { app, window, repo, shoot } = shot
  await openProject(shot)
  // Its background task keeps the agent at work, so the session it creates asks an approval.
  await sendMessage(window, "Start the dev server")
  await window
    .getByTestId("transcript")
    .getByText(/^Every order route answers 200/)
    .waitFor()
  const home = await app.evaluate(() => process.env["IVIN_HOME"] as string)
  const env = { ...process.env, IVIN_SOCKET: join(home, "run", "ivin.sock"), IVIN_SESSION_ID: "" }
  const parent = execFileSync("node", [cli, "session", "list", "--project", repo], {
    env,
    encoding: "utf8",
  }).split(" ")[0]!
  const created = new Promise<string>((resolve) =>
    execFile(
      "node",
      [cli, "session", "create", MESSAGE, "--worktree", "last-commit"],
      { env: { ...env, IVIN_SESSION_ID: parent } },
      (_error, stdout, stderr) => resolve(stdout + stderr),
    ),
  )
  await Promise.race([
    window.getByTestId("approval-sheet").waitFor(),
    created.then((answer) => Promise.reject(new Error(answer))),
  ])
  await shoot("approval")
  await window.getByRole("radio", { name: "Allow", exact: true }).focus()
  await window.keyboard.press("Enter")
  const answer = await created
  if (!answer.startsWith("Created")) throw new Error(answer)
  await window.getByRole("tab", { name: /Review the commits/ }).waitFor()
  await shoot("tab")
  const line = window.getByTestId("child-sessions-line")
  await line.getByText("Child session", { exact: true }).waitFor()
  await shoot("parent-line")
  await line.getByRole("button").click()
  await line.getByText("Parent session", { exact: true }).waitFor()
  await shoot("child-line")
  await line.getByRole("button").click()
  await line.getByText("Child session", { exact: true }).waitFor()
  await window.getByRole("button", { name: "Session menu" }).click()
  await window.getByRole("menuitem", { name: "New child session" }).hover()
  await shoot("menu")
  await window.getByRole("menuitem", { name: "New child session" }).click()
  await window.getByTestId("composer-child").getByRole("checkbox").waitFor()
  await shoot("composer")
  execFileSync("node", [cli, "session", "rename", LONG_TITLE], {
    env: { ...env, IVIN_SESSION_ID: parent },
  })
  await window.getByTestId("composer-child").getByText(LONG_TITLE).waitFor()
  await shoot("long-parent-title")
  // The child's group is named after its parent; the group's menu recolours it.
  const name = window.locator('[data-testid="tab-group"][data-look="bar"] button[aria-expanded]')
  await name.click({ button: "right" })
  await window.getByRole("menuitemradio", { name: "Purple" }).waitFor()
  await shoot("group-menu")
  await window.keyboard.press("Escape")
  await window.emulateMedia({ colorScheme: "dark" })
  await window.getByRole("textbox").first().hover()
  await shoot("group-unfolded-dark")
  await name.click()
  await window.locator('[data-testid="tab-group-heading"][data-selected]').waitFor()
  await window.getByRole("textbox").first().hover()
  await shoot("group-folded-selected-dark")
  await window.emulateMedia({ colorScheme: null })
  await name.click()
  await window.locator(".tabs").getByRole("button", { name: "New session" }).click()
  await window.getByTestId("tab").nth(3).waitFor()
  await name.click()
  await window.locator('[data-testid="tab"][data-icon-only]').first().waitFor()
  await shoot("group-folded")
  // Several tabs selected together, all in view, and the menu that acts on them.
  await name.click({ button: "right" })
  await window.getByRole("menuitem", { name: "Ungroup" }).click()
  await name.waitFor({ state: "detached" })
  const tabs = window.locator('[data-testid="tab"][data-look="bar"]')
  await tabs.nth(1).click({ modifiers: ["Shift"] })
  await window.locator("[data-in-selection]").nth(2).waitFor()
  await window.getByRole("textbox").first().hover()
  await window.keyboard.press("ControlOrMeta+\\")
  await window.getByRole("navigation", { name: "Sessions" }).waitFor({ state: "hidden" })
  await shoot("tabs-selected")
  const setLayout = (layout: string) =>
    window.evaluate(
      (value) =>
        document.querySelector(".iv-app:not([hidden])")?.setAttribute("data-window-layout", value),
      layout,
    )
  await setLayout("panels")
  await shoot("tabs-selected-floating")
  await setLayout("plane")
  await window.emulateMedia({ colorScheme: "dark" })
  await shoot("tabs-selected-dark")
  await window.emulateMedia({ colorScheme: null })
  await window.keyboard.press("ControlOrMeta+\\")
  await window.getByRole("navigation", { name: "Sessions" }).waitFor()
  await tabs.nth(1).click({ button: "right" })
  await window.getByRole("menuitem", { name: "New group with 3 tabs" }).waitFor()
  await shoot("selection-menu")
}

export const childSession: Scenario = { name: "child-session", run }
