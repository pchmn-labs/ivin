import { OnboardingRpcs } from "@ivin/contracts/onboarding"
import { Effect } from "effect"
import { Atom, AsyncResult } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

const onboardingStateAtom = serverRuntime
  .atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(OnboardingRpcs)
      return yield* client["onboarding.get"]()
    }),
  )
  .pipe(Atom.keepAlive)

// Set by the Show onboarding command, which shows it whatever the server says.
export const onboardingRequestedAtom = Atom.make(false).pipe(Atom.keepAlive)

export const onboardingClosedAtom = Atom.make(false).pipe(Atom.keepAlive)

// The screen with no project waits for this, so it does not flash before the onboarding.
export const onboardingPendingAtom = Atom.readable((get) =>
  AsyncResult.isInitial(get(onboardingStateAtom)),
)

export const onboardingShownAtom = Atom.readable((get) => {
  if (get(onboardingRequestedAtom)) return true
  const state = get(onboardingStateAtom)
  return !get(onboardingClosedAtom) && AsyncResult.isSuccess(state) && state.value.due
})
