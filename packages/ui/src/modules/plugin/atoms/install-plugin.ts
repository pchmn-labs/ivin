import { PluginRpcs } from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import type { InstallDraft } from "../rules/install-source.ts"
import { pluginStatusAtom } from "./plugin-status.ts"

// Null while no plugin is being added. Kept, as the install is, when the user leaves the page.
export const installDraftAtom = Atom.make<InstallDraft | null>(null).pipe(Atom.keepAlive)

// The plugin just installed, whose question takes the focus.
export const justInstalledAtom = Atom.make<string | null>(null).pipe(Atom.keepAlive)

export const installPluginAtom = serverRuntime
  .fn<InstallDraft>()(
    Effect.fnUntraced(function* ({ url, path, ref }, get) {
      const client = yield* rpcClient(PluginRpcs)
      const installed = yield* client["plugin.install"]({
        url: url.trim(),
        ...(path.trim() !== "" && { path: path.trim() }),
        ...(ref.trim() !== "" && { ref: ref.trim() }),
      })
      get.refresh(pluginStatusAtom)
      get.set(installDraftAtom, null)
      get.set(justInstalledAtom, installed.id)
    }),
  )
  .pipe(Atom.keepAlive)
