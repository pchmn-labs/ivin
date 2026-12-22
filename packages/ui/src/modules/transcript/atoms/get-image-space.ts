import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { type DeleteScope, imageSelectionOf } from "../rules/image-space.ts"

// Bumped by each delete, so every count shown reads the server again.
export const imageSpaceChangedAtom = Atom.make(0).pipe(Atom.keepAlive)

export const imageSpaceOf = Atom.family((scope: DeleteScope) =>
  serverRuntime.atom((get) =>
    Effect.gen(function* () {
      get(imageSpaceChangedAtom)
      const client = yield* rpcClient(TranscriptRpcs)
      return yield* client["transcript.getImageSpace"](imageSelectionOf(scope))
    }),
  ),
)
