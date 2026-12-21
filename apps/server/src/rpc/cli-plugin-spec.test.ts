import { PluginRpcs, type PluginSpec, type SlotContribution } from "@ivin/contracts/plugin"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { connect, type Socket } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { cliServerFor, runCli } from "./cli-server.ts"
import { layerPluginDomainServices, pluginHandlers } from "./handlers/plugin.ts"

const { withCliServer } = cliServerFor(PluginRpcs, pluginHandlers, layerPluginDomainServices)

const homeWithSlotPlugin = () => {
  const home = mkdtempSync(join(tmpdir(), "ivin-home-"))
  const folder = join(home, "plugins", "rows")
  mkdirSync(join(folder, "src"), { recursive: true })
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({ ivin: { id: "rows", ui: "src/ui.tsx", slots: ["rows.end"] } }),
  )
  writeFileSync(
    join(folder, "src/ui.tsx"),
    `declare module "@ivin/plugin-api/ui" {
  interface SlotProps {
    // After the last row.
    "rows.end": { readonly sessionId: string }
  }
}

export const activate = () => {}
`,
  )
  return home
}

// What the window sends: the server's own framing, one JSON message per line.
const connectWindow = (socketPath: string, contributions: ReadonlyArray<SlotContribution>) =>
  new Promise<Socket>((resolve, reject) => {
    const socket = connect(socketPath)
    socket.once("error", reject)
    socket.setEncoding("utf8")
    socket.on("data", (chunk: string) => {
      if (chunk.includes('"Exit"')) resolve(socket)
    })
    socket.write(
      `${JSON.stringify({
        _tag: "Request",
        id: "1",
        tag: "plugin.reportContributions",
        payload: { contributions },
        headers: [],
      })}\n`,
    )
  })

const specOf = async (socketPath: string, ...args: string[]) => {
  const run = await runCli(["plugin", "spec", "--json", ...args], { IVIN_SOCKET: socketPath })
  expect(run.stderr).toBe("")
  return JSON.parse(run.stdout) as PluginSpec & { ok: boolean }
}

const slotNamed = (spec: Pick<PluginSpec, "slots">, name: string) =>
  spec.slots.find((slot) => slot.name === name)

test("ivin plugin spec lists the app's and a plugin's slots with their props, and the window's contributions until it disconnects", async () => {
  const ivinHome = homeWithSlotPlugin()
  const toolCall: SlotContribution = {
    slot: "transcript.toolCall",
    id: "tool-calls/default",
    pluginId: "tool-calls",
    order: 0,
    replaces: null,
    tool: null,
  }
  const rowsEnd: SlotContribution = {
    slot: "rows.end",
    id: "other/rows.end",
    pluginId: "other",
    order: 1,
    replaces: null,
    tool: null,
  }
  const [before, during, scoped, slotsOnly, after] = await withCliServer(
    async (socketPath) => {
      const before = await specOf(socketPath)
      const window = await connectWindow(socketPath, [toolCall, rowsEnd])
      const during = await specOf(socketPath)
      const scoped = await specOf(socketPath, "--plugin", "rows")
      const slotsOnly = await specOf(socketPath, "--slots")
      window.destroy()
      await new Promise((resolve) => setTimeout(resolve, 200))
      return [before, during, scoped, slotsOnly, await specOf(socketPath)] as const
    },
    { ivinHome },
  )

  expect(slotNamed(before, "transcript.toolCall")).toMatchObject({
    plugin: null,
    props: "{ readonly item: ToolCallItem; readonly sessionId: string }",
    contributions: null,
  })
  expect(slotNamed(during, "transcript.toolCall")?.contributions).toEqual([toolCall])
  expect(slotNamed(during, "rows.end")).toEqual({
    name: "rows.end",
    plugin: "rows",
    props: "{ readonly sessionId: string }",
    doc: "After the last row.",
    contributions: [rowsEnd],
  })
  expect(during.types?.ui).toMatch(/plugin-api[/\\]src[/\\]ui\.ts$/)
  expect(scoped.plugins.map(({ id }) => id)).toEqual(["rows"])
  expect(scoped.slots.map(({ name }) => name)).toEqual(["rows.end"])
  expect(Object.keys(slotsOnly)).toEqual(["ok", "slots"])
  expect(slotNamed(after, "rows.end")?.contributions).toBeNull()
}, 30_000)

test("ivin plugin spec --plugin with an unknown id fails", async () => {
  const ivinHome = mkdtempSync(join(tmpdir(), "ivin-home-"))
  const run = await withCliServer(
    (socketPath) => runCli(["plugin", "spec", "--plugin", "nope"], { IVIN_SOCKET: socketPath }),
    { ivinHome },
  )
  expect(run.code).toBe(1)
  expect(run.stderr).toContain("No plugin has the id nope")
}, 10_000)
