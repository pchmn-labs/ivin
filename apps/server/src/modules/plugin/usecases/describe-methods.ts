import type { MethodDescriptions } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { readManifest } from "../rules/manifest.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { PluginBridge } from "./plugin-bridge.ts"
import { sourcedPluginFolders } from "./project-plugins.ts"

// From the manifests of trusted versions, never from one that waits for trust.
const protectedMethods = Effect.gen(function* () {
  const builtins = (yield* BuiltinPlugins)?.plugins ?? []
  const folders = yield* sourcedPluginFolders
  const byPlugin = new Map<string, Readonly<Record<string, string>>>()
  // The host's order: the first folder with an id runs, in place of a built-in plugin with that id.
  for (const { manifest } of [...folders.map(({ folder }) => folder), ...builtins]) {
    const reading = readManifest(manifest)
    if (reading.kind === "valid" && !byPlugin.has(reading.manifest.id))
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
    // A plugin whose new version fails to compile keeps its old one running: the text must be that one's.
    const running = new Map(
      (yield* (yield* PluginBridge).listMethods).map((method) => [method.method, method.protected]),
    )
    return items.map((item): A => {
      const described = listedBy(item).flatMap((id) => {
        if (running.has(id)) {
          const text = running.get(id)
          return text === undefined ? [] : [[id, text] as const]
        }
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
