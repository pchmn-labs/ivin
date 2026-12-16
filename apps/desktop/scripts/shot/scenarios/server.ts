import { descendantsOf } from "../../../e2e/processes.ts"
import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { app, window, shoot } = shot
  await openProject(shot)
  const [server] = descendantsOf(app.process().pid!).filter((proc) =>
    proc.command.includes("node.mojom.NodeService"),
  )
  process.kill(server!.pid, "SIGKILL")
  await window
    .getByRole("alert")
    .getByText(/Restarting it/)
    .waitFor()
  await shoot("server-restarting")
}

export const server: Scenario = { name: "server", run }
