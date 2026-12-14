import type { AttachedFile } from "@ivin/contracts/attached-file"
import type { AttachedFileRefused } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

export type AttachResult =
  | { readonly kind: "attached"; readonly file: AttachedFile }
  | { readonly kind: "refused"; readonly refusal: AttachedFileRefused["reason"] }
  | { readonly kind: "failed" }

// Concurrent, so a second drop never interrupts the copies of the first.
export const attachFilesAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly paths: ReadonlyArray<string>
}>()(
  Effect.fnUntraced(function* ({ sessionId, paths }) {
    const client = yield* ServerClient
    return yield* Effect.forEach(paths, (path) =>
      client["transcript.attachFile"]({ sessionId, path }).pipe(
        Effect.map((file): AttachResult => ({ kind: "attached", file })),
        Effect.catchTag("AttachedFileRefused", (refused) =>
          Effect.succeed<AttachResult>({ kind: "refused", refusal: refused.reason }),
        ),
        Effect.orElseSucceed((): AttachResult => ({ kind: "failed" })),
      ),
    )
  }),
  { concurrent: true },
)
