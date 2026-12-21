import { Effect } from "effect"
import { basename } from "node:path"
import { runText } from "./app-find.ts"
import type { Command } from "./command.ts"
import { Server } from "./connection.ts"

export const appList: Command = {
  name: "app list",
  summary: "List the mini-apps of the project and of ~/.ivin/apps, with their runs",
  usage: "ivin app list",
  description:
    "Prints one line per mini-app: its name, its scope (project or user), and whether it is stopped or the state of each of its runs with the folder it runs from. A project mini-app the user has not trusted says so. Under each mini-app, the description its app.json gives, then the ivin commands it declares, which `ivin run` runs while it is connected. Folders under .ivin/apps whose app.json is invalid are listed after, with what is wrong. With --json, each mini-app also has its folder.",
  options: {},
  maxArguments: 0,
  run: () =>
    Effect.gen(function* () {
      const { client } = yield* Server
      const { apps, invalid } = yield* client["miniApp.list"]({ folder: process.cwd() })
      const width = Math.max(0, ...apps.map((app) => basename(app.id).length))
      const lines = [
        ...apps.map((app) => {
          const trust = app.trust === "trusted" ? "" : "  not trusted"
          const runs = app.runs.length === 0 ? "stopped" : app.runs.map(runText).join("; ")
          const line = `${basename(app.id).padEnd(width)}  ${app.scope.padEnd(7)}  ${runs}${trust}`
          const commands = app.commands.map(
            ({ id, title }) => `\n  app.${basename(app.id)}.${id}  ${title}`,
          )
          const about = app.description === "" ? "" : `\n  ${app.description}`
          return line + about + commands.join("")
        }),
        ...invalid.map(({ folder, message }) => `invalid  ${folder}: ${message}`),
      ]
      return {
        ok: true,
        text: lines.length === 0 ? "No mini-app." : lines.join("\n"),
        json: { apps: apps.map((app) => ({ ...app, folder: app.id })), invalid },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
