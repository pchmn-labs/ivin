import { KeybindingRpcs, type KeybindingEdit } from "@ivin/contracts/keybinding"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

// One per command, so a change on one row does not interrupt the write of another.
export const editKeybindingsOf = Atom.family((_command: string) =>
  serverRuntime.fn<ReadonlyArray<KeybindingEdit>>()(
    Effect.fnUntraced(function* (edits) {
      const client = yield* rpcClient(KeybindingRpcs)
      yield* client["keybinding.edit"]({ edits })
    }),
  ),
)
