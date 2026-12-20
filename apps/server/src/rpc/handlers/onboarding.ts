import { OnboardingRpcs } from "@ivin/contracts/onboarding"
import { layerSqliteOnboardingStore } from "../../modules/onboarding/adapters/sqlite-onboarding-store.ts"
import { finishOnboarding } from "../../modules/onboarding/usecases/finish-onboarding.ts"
import { getOnboarding } from "../../modules/onboarding/usecases/get-onboarding.ts"
import { logFailures } from "./log-failures.ts"

export const layerOnboardingServices = layerSqliteOnboardingStore

export const onboardingHandlers = OnboardingRpcs.toLayer(
  logFailures(
    OnboardingRpcs.of({
      "onboarding.get": () => getOnboarding,
      "onboarding.finish": () => finishOnboarding,
    }),
  ),
)
