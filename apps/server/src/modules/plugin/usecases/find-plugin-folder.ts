import { PluginNotFound } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { declaredId } from "../rules/manifest.ts"
import { pluginFolders } from "./project-plugins.ts"
import { UserPlugins } from "./user-plugins.ts"

export const findPluginFolder = (id: string) =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    if (plugins === null) return yield* new PluginNotFound({ id })
    const folder = (yield* pluginFolders).find((candidate) => declaredId(candidate.manifest) === id)
    if (folder === undefined) return yield* new PluginNotFound({ id })
    return { plugins, folder }
  })
