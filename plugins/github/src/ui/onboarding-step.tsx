import { useEffect, useState } from "react"
import { Icon, SetupCheck, useRunServerCommand } from "@ivin/plugin-api/ui"
import { onboardingCheck, readAccounts, type AccountsResult } from "../rules/command-results.ts"

const isMac = /Mac/.test(navigator.platform)

export function OnboardingStep() {
  const run = useRunServerCommand()
  const [result, setResult] = useState<AccountsResult | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    setResult(null)
    void run("github.accounts").then((answer) => {
      if (!current) return
      setResult("failure" in answer ? { error: answer.failure } : readAccounts(answer.value))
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
