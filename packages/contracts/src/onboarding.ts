import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"

export const OnboardingState = Schema.Struct({
  // True until the onboarding was finished or skipped, unless a project was ever opened.
  due: Schema.Boolean,
})
export type OnboardingState = typeof OnboardingState.Type

export const OnboardingRpcs = RpcGroup.make(
  Rpc.make("onboarding.get", { success: OnboardingState }),
  Rpc.make("onboarding.finish"),
)
