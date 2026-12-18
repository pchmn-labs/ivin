import { sendMessage } from "../../../e2e/session-helpers.ts"
import { type Scenario, type Shot, openProject, askHowManyFiles } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await askHowManyFiles(window)
  await sendMessage(window, "Think about the empty order list")
  await window.getByTestId("thought-heading").locator(".iv-shimmer").waitFor()
  await shoot("streaming")
}

export const thinking: Scenario = { name: "thinking", run }
