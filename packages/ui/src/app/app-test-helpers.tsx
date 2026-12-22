import { defaultSettings } from "@ivin/contracts/setting"
import { DateTime } from "effect"
import { page } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { makeTestSession } from "../core/test-session.ts"
import { mountApp } from "./test-app.tsx"

export const openSessions = () => page.getByRole("tablist", { name: "Open tabs" })
export const mac = navigator.platform.includes("Mac")
export const mod = mac ? "Meta" : "Control"

export const mountWithSessions = async (
  titles: readonly [string, string] = ["First", "Second"],
  options: { otherProject?: boolean; layout?: "rail" } = {},
) => {
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  for (const [id, title] of [
    ["s1", titles[0]],
    ["s2", titles[1]],
  ] as const) {
    server.sessions.set(
      id,
      makeTestSession({ id, title, projectPath: "/dev/ivin", workingFolder: "/dev/ivin" }),
    )
  }
  server.openTab("s1")
  server.openTab("s2")
  if (options.otherProject) {
    server.openProject("/dev/other")
    server.openProject("/dev/ivin")
  }
  if (options.layout !== undefined) {
    server.setUserSettings({
      settings: { ...defaultSettings, sidebar: { layout: options.layout } },
      problem: null,
    })
  }
  await mountApp(server)
  return server
}
