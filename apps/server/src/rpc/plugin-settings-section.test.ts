import { Effect, Stream } from "effect"
import { expect, test, vi } from "vitest"
import { packageJson, tempDir, withServer, writePlugin } from "./plugin-test-server.ts"

vi.setConfig({ testTimeout: 60_000 })

const plugin = (id: string, settingsSection?: string) => ({
  "package.json": packageJson({
    id,
    ui: "src/ui.tsx",
    ...(settingsSection !== undefined && { settingsSection }),
  }),
  "src/ui.tsx": "export const activate = () => 1\n",
})

test("a plugin's UI entry carries the settings section its manifest names, and a name that is no section is logged", async () => {
  const home = tempDir("home")
  writePlugin(home, "tidy", plugin("tidy", "files"))
  writePlugin(home, "lost", plugin("lost", "nope"))
  writePlugin(home, "plain", plugin("plain"))

  const { listed, lostLog } = await withServer(home, (client) =>
    Effect.gen(function* () {
      const listed = yield* client["plugin.list"]().pipe(Stream.take(3), Stream.runCollect)
      return { listed, lostLog: yield* client["plugin.readLog"]({ id: "lost" }) }
    }),
  )

  const sectionOf = (id: string) =>
    listed.find((entry) => entry.id === id && entry._tag === "compiled")
  expect(sectionOf("tidy")).toMatchObject({ settingsSection: "files" })
  expect(sectionOf("plain")).not.toHaveProperty("settingsSection")
  expect(sectionOf("lost")).toMatchObject({ settingsSection: "nope" })
  expect(lostLog.join("\n")).toContain('ivin.settingsSection "nope" is not a settings section')
})
