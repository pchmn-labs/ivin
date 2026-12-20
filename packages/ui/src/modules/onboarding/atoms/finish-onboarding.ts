import { OnboardingRpcs } from "@ivin/contracts/onboarding"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { onboardingClosedAtom, onboardingRequestedAtom } from "./onboarding.ts"

// Closes it at once; the server's mark only keeps it from showing at the next launch.
export const finishOnboardingAtom = serverRuntime.fn<void>()(() =>
  Effect.gen(function* () {
    yield* Atom.set(onboardingRequestedAtom, false)
    yield* Atom.set(onboardingClosedAtom, true)
    const client = yield* rpcClient(OnboardingRpcs)
    yield* client["onboarding.finish"]()
  }),
)
