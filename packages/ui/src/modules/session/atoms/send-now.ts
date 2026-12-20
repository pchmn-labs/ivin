import { SessionRpcs } from "@ivin/contracts/session"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { Cause, Effect } from "effect"
import { Atom } from "effect/reactivity"
import type { ActionFailure } from "@ivin/plugin-api/ui"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { sendNowFailure } from "../rules/failure-message.ts"
import { sessionsOf } from "./list-sessions.ts"

export const sendNowFailures = makeKeyedValues<ActionFailure | null>(null)

export const sendNowFailureOf = sendNowFailures.of

export const sendNowAtom = serverRuntime
  .fn<{
    readonly projectPath: string
    readonly sessionId: string
  }>()(
    Effect.fnUntraced(function* ({ projectPath, sessionId }) {
      const client = yield* rpcClient(SessionRpcs)
      yield* Atom.set(sendNowFailureOf(sessionId), null)
      yield* client["session.sendNow"]({ sessionId }).pipe(
        Effect.flatMap((session) => sessionsOf(projectPath).upsert([session])),
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.void
            : Atom.set(sendNowFailureOf(sessionId), sendNowFailure(Cause.squash(cause))),
        ),
      )
    }),
  )
  .pipe(Atom.keepAlive)
