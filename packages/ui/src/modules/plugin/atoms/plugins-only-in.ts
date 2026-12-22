import { PluginRpcs, isPluginOnIn, type PluginOnlyIn } from "@ivin/contracts/plugin"
import { Effect, Stream } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"

const pluginsOnlyInResultAtom = serverRuntime
  .atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(PluginRpcs)
        return client["plugin.onlyIn"]()
      }),
    ),
  )
  .pipe(Atom.keepAlive)

// Until the server answers, every plugin shows everywhere.
export const pluginsOnlyInAtom = Atom.readable((get): ReadonlyArray<PluginOnlyIn> =>
  AsyncResult.getOrElse(get(pluginsOnlyInResultAtom), () => []),
)

export const isPluginOnInAtom = Atom.readable(
  (get) => (pluginId: string, project: string | null) =>
    isPluginOnIn(get(pluginsOnlyInAtom), pluginId, project),
)

export const isPluginOnInSelectedProjectAtom = Atom.readable((get) => {
  const onlyIn = get(pluginsOnlyInAtom)
  const project = get(selectedProjectAtom)?.path ?? null
  return (pluginId: string) => isPluginOnIn(onlyIn, pluginId, project)
})

// Keeps the array itself when nothing is filtered out, since readers memoize on it.
export const shownInSelectedProject = <T extends { readonly pluginId: string | null }>(
  all: Atom.Atom<ReadonlyArray<T>>,
) =>
  Atom.readable((get): ReadonlyArray<T> => {
    const isOn = get(isPluginOnInSelectedProjectAtom)
    const items = get(all)
    const shown = (item: T) => item.pluginId === null || isOn(item.pluginId)
    return items.every(shown) ? items : items.filter(shown)
  }).pipe(Atom.keepAlive)
