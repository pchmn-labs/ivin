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

// One per project, so a failure shows only on the project it belongs to.
export const setProjectDefaultsOf = Atom.family((path: string) =>
  serverRuntime.fn<ProjectDefaults>()(
    Effect.fnUntraced(function* (defaults) {
      const client = yield* ServerClient
      yield* Atom.set(chosenDefaultsOf(path), defaults)
      const saved = yield* client["project.setDefaults"]({ path, defaults }).pipe(
        // Back to what the server holds: an earlier pick this one interrupted may not have reached it.
        Effect.tapError(() =>
          Atom.set(chosenDefaultsOf(path), null).pipe(
            Effect.andThen(Atom.refresh(savedDefaultsOf(path))),
          ),
        ),
      )
      yield* Atom.set(chosenDefaultsOf(path), saved)
    }),
  ),
)
