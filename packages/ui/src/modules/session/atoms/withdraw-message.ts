import { SessionRpcs } from "@ivin/contracts/session"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { Cause, Effect } from "effect"
import { Atom } from "effect/reactivity"
import type { ActionFailure } from "@ivin/plugin-api/ui"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { withdrawMessageFailure } from "../rules/failure-message.ts"
import { sessionsOf } from "./list-sessions.ts"

export const withdrawMessageFailures = makeKeyedValues<
  (ActionFailure & { readonly messageId: string }) | null
>(null)

export const withdrawMessageFailureOf = withdrawMessageFailures.of

export const withdrawMessageAtom = serverRuntime
  .fn<{
    readonly projectPath: string
    readonly sessionId: string
    readonly messageId: string
  }>()(
    Effect.fnUntraced(function* ({ projectPath, sessionId, messageId }) {
      const client = yield* rpcClient(SessionRpcs)
      yield* Atom.set(withdrawMessageFailureOf(sessionId), null)
      yield* client["session.withdrawMessage"]({ sessionId, messageId }).pipe(
        Effect.flatMap((session) => sessionsOf(projectPath).upsert([session])),
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.void
            : Atom.set(withdrawMessageFailureOf(sessionId), {
                messageId,
                ...withdrawMessageFailure(Cause.squash(cause)),
              }),
        ),
      )
    }),
  )
  .pipe(Atom.keepAlive)
