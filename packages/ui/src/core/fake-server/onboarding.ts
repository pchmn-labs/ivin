import { Effect } from "effect"
import { OnboardingRpcs } from "@ivin/contracts/onboarding"

export interface FakeOnboarding {
  // What `onboarding.get` answers; false by default, so a test sees the app as after its first launch.
  due: boolean
  finishCalls: number
}

export const fakeOnboardingSlice = () => {
  const onboarding: FakeOnboarding = {
    due: false,
    finishCalls: 0,
  }
  const handlers = OnboardingRpcs.of({
    "onboarding.get": () => Effect.sync(() => ({ due: onboarding.due })),
    "onboarding.finish": () =>
      Effect.sync(() => {
        onboarding.finishCalls++
        onboarding.due = false
      }),
  })
  return { group: OnboardingRpcs, handlers, controls: { onboarding } }
}
