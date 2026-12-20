import type { PluginStatus } from "@ivin/contracts/plugin"
import { expect, test } from "vitest"
import { halvesText, healthOf, inQuarantine, installedPlugins } from "./installed-plugins.ts"

const status = (id: string, extra: Partial<PluginStatus> = {}): PluginStatus => ({
  id,
  name: id,
  source: "builtin",
  ui: "active",
  server: "none",
  ...extra,
})

test("a plugin with a failed half is failed, then one with a disabled half is disabled", () => {
  expect(healthOf(status("a"))).toBe("active")
  expect(healthOf(status("a", { server: "failed" }))).toBe("failed")
  expect(healthOf(status("a", { ui: "disabled", server: "disabled" }))).toBe("disabled")
  expect(healthOf(status("a", { ui: "disabled", server: "failed" }))).toBe("failed")
  expect(healthOf(status("a", { refusal: "Uses an id" }))).toBe("refused")
})

test("only a plugin in a quarantine group is in quarantine", () => {
  expect(inQuarantine(status("a", { server: "active", group: "quarantine:a" }))).toBe(true)
  expect(inQuarantine(status("a", { server: "active", group: "shared" }))).toBe(false)
  expect(inQuarantine(status("a"))).toBe(false)
})

test("the halves a plugin has", () => {
  expect(halvesText(status("a"))).toBe("UI")
  expect(halvesText(status("a", { ui: "none", server: "active" }))).toBe("Server")
  expect(halvesText(status("a", { server: "active" }))).toBe("UI + server")
})

test("plugins that need the user leave the list, which keeps the ones turned off and lists the user's own first", () => {
  const { needsYou, listed } = installedPlugins([
    status("files"),
    status("zed", { source: "user" }),
    status("linter", { source: "user", server: "failed" }),
    status("snippets", { source: "project" }),
    status("alpha", { source: "user" }),
    status("muted", { source: "user", ui: "disabled", server: "disabled", off: true }),
  ])
  expect(needsYou.map(({ id }) => id)).toEqual(["linter"])
  expect(listed.map(({ id }) => id)).toEqual(["alpha", "muted", "zed", "snippets", "files"])
})
