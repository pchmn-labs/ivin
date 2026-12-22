import { useEffect, useState } from "react"
import { Icon, SetupCheck, useCallMethod } from "@ivin/plugin-api/ui"
import { onboardingCheck, type AccountsResult } from "../rules/accounts.ts"

const isMac = /Mac/.test(navigator.platform)

export function OnboardingStep() {
  const call = useCallMethod()
  const [result, setResult] = useState<AccountsResult | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    setResult(null)
    void call("github.accounts").then((answer) => {
      if (!current) return
      setResult("failure" in answer ? { error: answer.failure } : answer.value)
    })
    return () => {
      current = false
    }
  }, [attempt])

  return (
    <SetupCheck
      name="GitHub CLI"
      mark={<Icon name="github" />}
      {...onboardingCheck(result, isMac)}
      onCheck={() => setAttempt((n) => n + 1)}
    />
  )
}
