import type { PluginSource, PluginStatus } from "@ivin/contracts/plugin"

export type PluginHealth = "active" | "failed" | "disabled"

export const healthOf = ({ ui, server }: PluginStatus): PluginHealth =>
  ui === "failed" || server === "failed"
    ? "failed"
    : ui === "disabled" || server === "disabled"
      ? "disabled"
      : "active"

export const halvesText = ({ ui, server }: PluginStatus): string =>
  ui !== "none" && server !== "none" ? "UI + server" : ui !== "none" ? "UI" : "Server"

export const SOURCE_TEXT: Record<PluginSource, string> = {
  builtin: "Built-in",
  user: "User",
  project: "Project",
}

const SOURCE_ORDER: ReadonlyArray<PluginSource> = ["user", "project", "builtin"]

// The plugins that need the user come out of the table; the rest are listed with the user's own first.
export const installedPlugins = (statuses: ReadonlyArray<PluginStatus>) => ({
  needsYou: statuses.filter((status) => healthOf(status) !== "active"),
  running: statuses
    .filter((status) => healthOf(status) === "active")
    .toSorted(
      (a, b) =>
        SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source) ||
        a.name.localeCompare(b.name),
    ),
})
