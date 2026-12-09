import { useAtomSet } from "@effect/atom-react"
import { Cause, Exit } from "effect"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { finishOnboardingAtom } from "../atoms/finish-onboarding.ts"

export function useFinishOnboarding() {
  const finish = useAtomSet(finishOnboardingAtom, { mode: "promiseExit" })
  return async () => {
    const exit = await finish()
    if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
      notify({
        message: "ivin could not save that the setup is done, so it shows again next launch.",
      })
  }
}
