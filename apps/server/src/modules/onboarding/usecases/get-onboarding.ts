import type { OnboardingState } from "@ivin/contracts/onboarding"
import { Effect } from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { OnboardingStore } from "./onboarding-store.ts"

export const getOnboarding = Effect.gen(function* () {
  const onboarding = yield* OnboardingStore
  const projects = yield* ProjectStore
  const state: OnboardingState = {
    due: !(yield* onboarding.finished) && !(yield* projects.anyKnown),
  }
  return state
})
