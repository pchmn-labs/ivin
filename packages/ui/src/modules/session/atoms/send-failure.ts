import { makeKeyedValues } from "@ivin/state/keyed-values"
import type { ActionFailure, Draft } from "@ivin/plugin-api/ui"

export interface SendFailure extends ActionFailure {
  readonly draft: Draft
}

// The last send of the session that failed, kept for its composer to show when it mounts.
export const sendFailures = makeKeyedValues<SendFailure | null>(null)

export const sendFailureOf = sendFailures.of
