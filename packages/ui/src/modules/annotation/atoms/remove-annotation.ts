import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const removeAnnotationAtom = serverRuntime.fn<{ readonly id: string }>()(
  Effect.fnUntraced(function* ({ id }) {
    const client = yield* rpcClient(AnnotationRpcs)
    yield* client["annotation.remove"]({ id })
  }),
)
