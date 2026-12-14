import type { ProjectDefaults } from "@ivin/contracts/harness"
import { Effect } from "effect"
import { Atom, AsyncResult } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

const savedDefaultsOf = Atom.family((path: string) =>
  serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* ServerClient
      return yield* client["project.getDefaults"]({ path })
    }),
  ),
)

const chosenDefaultsOf = Atom.family((_path: string) =>
  Atom.make<ProjectDefaults | null>(null).pipe(Atom.keepAlive),
)

// Null until the server answers.
export const projectDefaultsOf = Atom.family((path: string) =>
  Atom.readable(
    (get) =>
      get(chosenDefaultsOf(path)) ?? AsyncResult.getOrElse(get(savedDefaultsOf(path)), () => null),
  ),
)

export const setProjectDefaultsAtom = serverRuntime.fn<{
  readonly path: string
  readonly defaults: ProjectDefaults
}>()(
  Effect.fnUntraced(function* ({ path, defaults }) {
    const client = yield* ServerClient
    const before = yield* Atom.get(chosenDefaultsOf(path))
    yield* Atom.set(chosenDefaultsOf(path), defaults)
    const saved = yield* client["project.setDefaults"]({ path, defaults }).pipe(
      Effect.tapError(() => Atom.set(chosenDefaultsOf(path), before)),
    )
    yield* Atom.set(chosenDefaultsOf(path), saved)
  }),
)
