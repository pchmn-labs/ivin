import { DateTime, Effect } from "effect"
import { OnboardingStore } from "./onboarding-store.ts"

export const finishOnboarding = Effect.gen(function* () {
  const store = yield* OnboardingStore
  yield* store.finish(yield* DateTime.now)
})
