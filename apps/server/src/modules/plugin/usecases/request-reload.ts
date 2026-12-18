import { Effect } from "effect"
import { readManifest } from "../rules/manifest.ts"
import { logReload } from "./log-reload.ts"
import { disabledPlugins } from "./plugin-switches.ts"
import { PluginReloads } from "./plugin-reloads.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { pluginFolders } from "./project-plugins.ts"
import { UserPlugins } from "./user-plugins.ts"

// For a change on disk: the type errors are logged beside the reload, which does not wait for them.
export const requestReload = (folderName: string) =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    const reloads = yield* PluginReloads
    // A project plugin's edit changes what the trust prompt shows, even when nothing reloads.
    yield* (yield* ProjectPluginUpdates).publish
    yield* reloads.request(folderName)
    const folder =
      plugins === null ? undefined : (yield* pluginFolders).find((f) => f.name === folderName)
    const reading = readManifest(folder?.manifest ?? null)
    const disabled = yield* disabledPlugins
    if (folder !== undefined && reading.kind === "valid" && !disabled.has(reading.manifest.id)) {
      yield* logReload(folder, reading.manifest.id)
    }
  })
