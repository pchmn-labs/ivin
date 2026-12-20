import type { AttachedFile } from "@ivin/contracts/attached-file"
import { TranscriptRpcs, type AttachedFileRefused } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export type AttachResult =
  | { readonly kind: "attached"; readonly file: AttachedFile }
  | { readonly kind: "refused"; readonly refusal: AttachedFileRefused["reason"] }
  | { readonly kind: "failed" }

// One atom per call: a shared fn atom hands calls that overlap the result of the first.
export const attachFileOf = Atom.family((_call: string) =>
  serverRuntime.fn<{ readonly sessionId: string; readonly path: string }>()(
    Effect.fnUntraced(function* ({ sessionId, path }) {
      const client = yield* rpcClient(TranscriptRpcs)
      return yield* client["transcript.attachFile"]({ sessionId, path }).pipe(
        Effect.map((file): AttachResult => ({ kind: "attached", file })),
        Effect.catchTag("AttachedFileRefused", (refused) =>
          Effect.succeed<AttachResult>({ kind: "refused", refusal: refused.reason }),
        ),
      )
    }),
  ),
)
