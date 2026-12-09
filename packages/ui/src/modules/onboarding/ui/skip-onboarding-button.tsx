import { Button } from "../../../core/components/button/button.tsx"
import { useFinishOnboarding } from "../hooks/use-finish-onboarding.ts"

export function SkipOnboardingButton() {
  const finish = useFinishOnboarding()
  return (
    <Button variant="ghost" size="sm" onClick={() => void finish()}>
      Skip setup
    </Button>
  )
}
