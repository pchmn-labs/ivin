import type { MethodDescriptions } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { readManifest } from "../rules/manifest.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { sourcedPluginFolders } from "./project-plugins.ts"

// From the manifests of the versions that run, never from a version that waits for trust.
const protectedMethods = Effect.gen(function* () {
  const builtins = (yield* BuiltinPlugins)?.plugins ?? []
  const folders = yield* sourcedPluginFolders
  const byPlugin = new Map<string, Readonly<Record<string, string>>>()
  for (const { manifest } of [...builtins, ...folders.map(({ folder }) => folder)]) {
    const reading = readManifest(manifest)
    // A later plugin replaces the one with the same id.
    if (reading.kind === "valid")
      byPlugin.set(reading.manifest.id, reading.manifest.protectedMethods)
  }
  return byPlugin
})

interface ListsMethods {
  readonly methodDescriptions?: MethodDescriptions
}

// Adds what the protected methods each item lists do, for the trust prompts and the settings.
export const describeMethods = <A extends ListsMethods>(
  items: ReadonlyArray<A>,
  listedBy: (item: A) => ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    // Resolving the plugins hashes their folders: skipped when nothing lists a method.
    if (items.every((item) => listedBy(item).length === 0)) return items
    const byPlugin = yield* protectedMethods
    return items.map((item): A => {
      const described = listedBy(item).flatMap((id) => {
        const dot = id.indexOf(".")
        const methods = byPlugin.get(id.slice(0, dot)) ?? {}
        const name = id.slice(dot + 1)
        return Object.hasOwn(methods, name) ? [[id, methods[name]!] as const] : []
      })
      return described.length === 0
        ? item
        : { ...item, methodDescriptions: Object.fromEntries(described) }
    })
  })
