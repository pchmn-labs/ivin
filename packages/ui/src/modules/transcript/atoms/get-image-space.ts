import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { type DeleteScope, imageSelectionOf } from "../rules/image-space.ts"

// Bumped by each delete, so every count shown reads the server again.
export const imageSpaceChangedAtom = Atom.make(0).pipe(Atom.keepAlive)

export const imageSpaceOf = Atom.family((scope: DeleteScope) =>
  serverRuntime.atom((get) =>
    Effect.gen(function* () {
      get(imageSpaceChangedAtom)
      const client = yield* ServerClient
      return yield* client["transcript.getImageSpace"](imageSelectionOf(scope))
    }),
  ),
)
