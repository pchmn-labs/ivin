import { type Scenario, type Shot } from "../app.ts"

const run = async (shot: Shot) => {
  const { app, window, repo, shoot } = shot
  await window.getByRole("heading", { name: "Your agent" }).waitFor()
  await shoot("onboarding-agent")
  const continueButton = window.getByRole("button", { name: "Continue", exact: true })
  await continueButton.click()
  await window.getByRole("heading", { name: "GitHub" }).waitFor()
  await continueButton.click()
  await window.getByRole("heading", { name: "How you work" }).waitFor()
  await shoot("onboarding-settings")
  await window.getByRole("button", { name: "Skip setup" }).click()
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
  }, repo)
  await window.getByRole("button", { name: "Open folder…" }).click()
  await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).waitFor()
  await shoot("trust-project")
  await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click()
  await window.getByTestId("project-name").getByText("my-project").waitFor()
  await window.getByText("No session open", { exact: true }).waitFor()
  await shoot("no-session-open")
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await shoot("new-session")
  await window.getByRole("button", { name: "Review" }).click()
  await window.getByText("Files").first().waitFor()
  await shoot("project-plugin-sheet")
  await window.getByRole("button", { name: "Trust this version" }).click()
  await window.getByRole("button", { name: "Trust this version" }).waitFor({ state: "detached" })
}

export const onboarding: Scenario = { name: "onboarding", firstLaunch: true, run }
