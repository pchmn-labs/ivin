import type { PluginHalfState, PluginStatus } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { readManifest, type UiManifest } from "../rules/manifest.ts"
import { groupOfSource, quarantineGroup } from "../rules/plugin-group.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { describeMethods } from "./describe-methods.ts"
import { resolveExternalPlugins } from "./external-plugins-resolved.ts"
import { ExternalPlugins } from "./external-plugins.ts"
import { PluginHost } from "./plugin-host.ts"
import { disabledPlugins } from "./plugin-switches.ts"
import { pluginsOnlyIn } from "./plugins-only-in.ts"
import { resolveProjectPlugins, sourcedPluginFolders } from "./project-plugins.ts"
import { ServerHalves } from "./server-halves.ts"
import { UserPlugins } from "./user-plugins.ts"

const describe = ({ description, agentInstructions }: UiManifest) => ({
  ...(description !== null && { description }),
  ...(agentInstructions !== null && { agentInstructions }),
})

export const listPluginStatus = Effect.gen(function* () {
  const plugins = yield* UserPlugins
  if (plugins === null) return []
  const host = yield* PluginHost
  const halves = yield* ServerHalves
  const disabled = yield* disabledPlugins
  const folders = yield* sourcedPluginFolders
  const external = yield* ExternalPlugins
  const statuses: PluginStatus[] = []
  for (const { folder, source } of folders) {
    const installedFrom =
      source === "external" && external !== null
        ? yield* external.source(folder.label ?? folder.name)
        : null
    const where =
      source === "user" ? { folder: folder.path } : installedFrom === null ? {} : { installedFrom }
    const reading = readManifest(folder.manifest)
    if (reading.kind === "invalid") {
      const id = folder.label ?? folder.name
      statuses.push({ id, name: id, source, ui: "failed", server: "failed", ...where })
      continue
    }
    const { id, name, ui, server, permissions } = reading.manifest
    const about = describe(reading.manifest)
    const group =
      server === null
        ? {}
        : {
            group: (yield* halves.isQuarantined(id)) ? quarantineGroup(id) : groupOfSource(source),
          }
    if (disabled.has(id)) {
      statuses.push({
        id,
        name,
        ...about,
        source,
        ui: "disabled",
        server: "disabled",
        off: true,
        ...group,
        ...where,
        permissions,
      })
      continue
    }
    const uiState: PluginHalfState =
      ui === null
        ? "none"
        : yield* plugins.compile({ id, path: folder.path, entry: ui, half: "ui" }).pipe(
            Effect.as<PluginHalfState>("active"),
            Effect.catchTag("PluginNotCompiled", () => Effect.succeed<PluginHalfState>("failed")),
          )
    // Without a plugin host the half never runs.
    const serverState: PluginHalfState =
      server === null
        ? "none"
        : ((yield* halves.get(id)) ?? (host === null ? "disabled" : "failed"))
    statuses.push({
      id,
      name,
      ...about,
      source,
      ui: uiState,
      server: serverState,
      ...group,
      ...where,
      permissions,
    })
  }
  const listed = new Set(statuses.map(({ id }) => id))
  for (const builtin of (yield* BuiltinPlugins)?.plugins ?? []) {
    const reading = readManifest(builtin.manifest)
    if (reading.kind !== "valid" || listed.has(reading.manifest.id)) continue
    const { id, name, permissions } = reading.manifest
    const about = describe(reading.manifest)
    const group = builtin.server === null ? {} : { group: groupOfSource("builtin") }
    if (disabled.has(id)) {
      statuses.push({
        id,
        name,
        ...about,
        source: "builtin",
        ui: "disabled",
        server: "disabled",
        off: true,
        ...group,
        permissions,
      })
      continue
    }
    const serverState: PluginHalfState =
      builtin.server === null
        ? "none"
        : ((yield* halves.get(id)) ?? (host === null ? "disabled" : "failed"))
    statuses.push({
      id,
      name,
      ...about,
      source: "builtin",
      ui: builtin.ui === null ? "none" : "active",
      server: serverState,
      ...group,
      permissions,
    })
  }
  const resolvedExternal = yield* resolveExternalPlugins
  const waiting = new Map(
    resolvedExternal.plugins.flatMap(({ plugin }) =>
      plugin.state === "trusted" ? [] : [[plugin.id, plugin] as const],
    ),
  )
  for (const [at, status] of statuses.entries()) {
    const plugin = waiting.get(status.id)
    if (status.source === "external" && plugin !== undefined) {
      statuses[at] = { ...status, waitsForTrust: plugin.state as "new" | "changed" }
    }
  }
  for (const plugin of waiting.values()) {
    if (plugin.state !== "new") continue
    statuses.push({
      id: plugin.id,
      name: plugin.name,
      source: "external",
      ui: "disabled",
      server: "disabled",
      permissions: plugin.permissions,
      ...(plugin.agentInstructions !== undefined && {
        agentInstructions: plugin.agentInstructions,
      }),
      installedFrom: plugin.source,
      waitsForTrust: "new",
    })
  }
  for (const { id, name, reason } of resolvedExternal.refused) {
    statuses.push({
      id,
      name,
      source: "external",
      ui: "disabled",
      server: "disabled",
      refusal: reason,
    })
  }
  for (const { refused } of yield* resolveProjectPlugins) {
    for (const { id, name, reason } of refused) {
      statuses.push({
        id,
        name,
        source: "project",
        ui: "disabled",
        server: "disabled",
        refusal: reason,
      })
    }
  }
  const onlyIn = new Map((yield* pluginsOnlyIn).map(({ id, projects }) => [id, projects]))
  const described = yield* describeMethods(
    statuses,
    ({ permissions }) => permissions?.methods ?? [],
  )
  return described.map((status) => {
    const projects = onlyIn.get(status.id)
    // A refused plugin shares its id with the one that runs: that one's projects are not its own.
    return projects === undefined || disabled.has(status.id) || status.refusal !== undefined
      ? status
      : { ...status, projects }
  })
})
