import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, askHowManyFiles, newSession, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  await sendMessage(window, "Work through the to-dos for the empty order list")
  await window.getByText("Now I'll run the tests of the module.").waitFor()
  await shoot("running")
  await newSession(window)
  await sendMessage(window, "Leave two to-dos for the empty order list")
  await window.getByRole("button", { name: /2 to-dos left/ }).click()
  await window.getByTestId("todo-list").getByText("Update the changelog").waitFor()
  await shoot("left")
}

export const todoList: Scenario = { name: "todo-list", run }
