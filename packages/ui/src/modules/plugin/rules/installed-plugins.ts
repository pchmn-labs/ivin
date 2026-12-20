import type { PluginSource, PluginStatus } from "@ivin/contracts/plugin"

export type PluginHealth = "active" | "failed" | "disabled" | "refused"

export const healthOf = ({ ui, server, refusal }: PluginStatus): PluginHealth =>
  refusal !== undefined
    ? "refused"
    : ui === "failed" || server === "failed"
      ? "failed"
      : ui === "disabled" || server === "disabled"
        ? "disabled"
        : "active"

export const halvesText = ({ ui, server }: PluginStatus): string =>
  ui !== "none" && server !== "none" ? "UI + server" : ui !== "none" ? "UI" : "Server"

export const inQuarantine = ({ group }: PluginStatus): boolean =>
  group !== undefined && group.startsWith("quarantine:")

export const SOURCE_TEXT: Record<PluginSource, string> = {
  builtin: "Built-in",
  user: "User",
  project: "Project",
  external: "External",
}

const SOURCE_ORDER: ReadonlyArray<PluginSource> = ["user", "external", "project", "builtin"]

// A plugin the user turned off stays in the list, where its switch turns it back on.
const listed = (status: PluginStatus) => status.off === true || healthOf(status) === "active"

// A plugin never trusted runs nothing: the trust sheet asks about it.
export const installedPlugins = (all: ReadonlyArray<PluginStatus>) => {
  const statuses = all.filter((status) => status.waitsForTrust !== "new")
  return {
    needsYou: statuses.filter((status) => !listed(status)),
    listed: statuses
      .filter(listed)
      .toSorted(
        (a, b) =>
          SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source) ||
          a.name.localeCompare(b.name),
      ),
  }
}
