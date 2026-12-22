import type { PluginSpec, PluginSpecSlot } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { readManifest } from "../rules/manifest.ts"
import {
  nativeSlotDeclarations,
  pluginSlotDeclarations,
  type SlotDeclaration,
} from "../rules/slot-declarations.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { listPluginStatus } from "./list-plugin-status.ts"
import { PluginBridge } from "./plugin-bridge.ts"
import { sourcedPluginFolders } from "./project-plugins.ts"
import { SlotContributions } from "./slot-contributions.ts"
import { UserPlugins } from "./user-plugins.ts"

interface ActivePlugin {
  readonly id: string
  readonly slots: ReadonlyArray<string>
  readonly declarations: ReadonlyArray<SlotDeclaration>
}

const activePlugins = (active: ReadonlySet<string>) =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    const found = new Map<string, ActivePlugin>()
    for (const { folder } of yield* sourcedPluginFolders) {
      const reading = readManifest(folder.manifest)
      if (reading.kind !== "valid" || !active.has(reading.manifest.id)) continue
      const { id, slots } = reading.manifest
      if (found.has(id)) continue
      const sources = plugins === null ? [] : yield* plugins.readSources(folder.path)
      found.set(id, { id, slots, declarations: sources.flatMap(pluginSlotDeclarations) })
    }
    for (const builtin of (yield* BuiltinPlugins)?.plugins ?? []) {
      const reading = readManifest(builtin.manifest)
      if (reading.kind !== "valid" || !active.has(reading.manifest.id)) continue
      const { id, slots } = reading.manifest
      if (found.has(id)) continue
      found.set(id, { id, slots, declarations: builtin.slotDeclarations ?? [] })
    }
    return [...found.values()]
  })

export const pluginSpec = Effect.gen(function* () {
  const plugins = yield* UserPlugins
  const statuses = yield* listPluginStatus
  const commands = yield* Effect.flatMap(PluginBridge, (bridge) => bridge.listCommands)
  const contributions = yield* Effect.flatMap(SlotContributions, (window) => window.current)
  const contributionsTo = (slot: string) =>
    contributions === null
      ? null
      : contributions.filter((contribution) => contribution.slot === slot)
  const apiFiles = plugins === null ? null : yield* plugins.apiFiles
  const native =
    plugins === null || apiFiles === null
      ? []
      : nativeSlotDeclarations((yield* plugins.readText(apiFiles.ui)) ?? "")
  const active = yield* activePlugins(
    new Set(statuses.flatMap(({ id, ui }) => (ui === "active" ? [id] : []))),
  )
  // A plugin that adds to another's slot repeats its `declare module`: the owner's comes first.
  const declarationOf = (owner: ActivePlugin, slot: string) =>
    [owner, ...active].flatMap(({ declarations }) => declarations).find(({ name }) => name === slot)
  const slots: PluginSpecSlot[] = [
    ...native.map(({ name, props, doc }) => ({
      name,
      plugin: null,
      props,
      doc,
      contributions: contributionsTo(name),
    })),
    ...active.flatMap((owner) =>
      owner.slots.map((name) => {
        const declaration = declarationOf(owner, name)
        return {
          name,
          plugin: owner.id,
          props: declaration?.props ?? null,
          doc: declaration?.doc ?? null,
          contributions: contributionsTo(name),
        }
      }),
    ),
  ]
  return {
    plugins: statuses,
    slots,
    commands,
    types: apiFiles,
  } satisfies PluginSpec
})
