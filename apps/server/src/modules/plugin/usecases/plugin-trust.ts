import type { ProjectPlugin } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { readManifest, type UiManifest } from "../rules/manifest.ts"
import { changedFiles, unifiedDiff, type PluginTree } from "../rules/plugin-diff.ts"
import { decideTrust, permissionList, type TrustedVersion } from "../rules/project-plugin-trust.ts"
import { BuiltinPlugins } from "./builtin-plugins.ts"
import { ExternalPlugins } from "./external-plugins.ts"
import { UserPlugins, type PluginFolder, type UserPluginsService } from "./user-plugins.ts"

const trustedVersionOf = (plugins: UserPluginsService, hash: string) =>
  Effect.gen(function* () {
    const path = yield* plugins.trustedFolder(hash)
    const tree = path === null ? null : yield* plugins.readTree(path)
    return path === null || tree === null ? null : { path, files: tree.files }
  })

const manifestOf = (files: PluginTree) => files.get("package.json")?.text ?? null

// What runs for a plugin folder against the version the user trusted; null when the folder is gone or changed while it was copied.
export const resolveTrust = ({
  plugins,
  folder,
  key,
  manifest,
  trusted: given,
  fullTrust,
}: {
  readonly plugins: UserPluginsService
  readonly folder: PluginFolder
  readonly key: string
  readonly manifest: UiManifest
  readonly trusted: TrustedVersion | null
  readonly fullTrust: boolean
}) =>
  Effect.gen(function* () {
    const tree = yield* plugins.readTree(folder.path)
    if (tree === null) return null
    // What the user is shown must come from the files whose hash they trust.
    const reading = readManifest(manifestOf(tree.files))
    if (reading.kind === "invalid" || reading.manifest.id !== manifest.id) return null
    const { id, name, server, permissions, agentInstructions } = reading.manifest
    let trusted = given
    const previous =
      trusted === null || trusted.hash === tree.hash
        ? null
        : yield* trustedVersionOf(plugins, trusted.hash)
    // A trusted version whose copy is gone cannot keep running: the plugin is asked about again.
    if (trusted !== null && trusted.hash !== tree.hash && previous === null) trusted = null
    const decision = decideTrust({
      trusted,
      hash: tree.hash,
      permissions: permissionList(permissions),
      fullTrust,
    })
    const diffBase = previous?.files ?? null
    const settled = decision.state === "trusted"
    // What runs is always the copy that hashes to what the user trusted, never the live folder.
    const copy = settled
      ? ((yield* plugins.trustedFolder(tree.hash)) ??
        (yield* plugins.keepTrusted(tree.hash, folder.path)))
      : null
    // The files changed between the read and the copy: the next change on disk resolves again.
    if (settled && copy === null) return null
    const runPath = copy ?? previous?.path ?? null
    const run: PluginFolder | null =
      runPath === null
        ? null
        : {
            name: key,
            label: folder.name,
            path: runPath,
            manifest: settled ? manifestOf(tree.files) : manifestOf(previous!.files),
          }
    const plugin: ProjectPlugin = {
      id,
      name,
      state: decision.state,
      hash: tree.hash,
      files: settled ? [] : changedFiles(diffBase, tree.files),
      diff: settled ? "" : unifiedDiff(diffBase, tree.files),
      permissionsChanged: decision.permissionsChanged,
      permissions,
      hasServer: server !== null,
      ...(agentInstructions !== null && { agentInstructions }),
    }
    return { tree, wasTrusted: trusted !== null, diffBase, decision, run, plugin }
  })

// The ids a project or external plugin cannot take, with why; `withExternal` adds the external plugins'.
export const takenIds = (withExternal: boolean) =>
  Effect.gen(function* () {
    const taken = new Map<string, string>()
    const idOf = (manifest: string | null) => {
      const reading = readManifest(manifest)
      return reading.kind === "valid" ? reading.manifest.id : null
    }
    for (const builtin of (yield* BuiltinPlugins)?.plugins ?? []) {
      const id = idOf(builtin.manifest)
      if (id !== null) taken.set(id, `Uses the id of the built-in plugin "${id}"`)
    }
    for (const folder of yield* (yield* UserPlugins)!.folders) {
      const id = idOf(folder.manifest)
      if (id !== null) taken.set(id, `Uses the id of the user plugin "${id}"`)
    }
    const external = withExternal ? yield* ExternalPlugins : null
    for (const folder of external === null ? [] : yield* external.folders) {
      const id = idOf(folder.manifest)
      if (id !== null && !taken.has(id)) taken.set(id, `Uses the id of the external plugin "${id}"`)
    }
    return taken
  })
