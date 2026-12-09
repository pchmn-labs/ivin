import { useAtomRefresh, useAtomValue } from "@effect/atom-react"
import type { SetupCheckProps } from "@ivin/plugin-api/ui"
import { AsyncResult } from "effect/reactivity"
import { checkHarnessAtom } from "../../server/atoms/check-harness.ts"
import { HARNESSES } from "../../session/rules/harnesses.ts"
import { agentCheck } from "../rules/agent-check.ts"

export const useAgentCheck = () => {
  const result = useAtomValue(checkHarnessAtom)
  const refresh = useAtomRefresh(checkHarnessAtom)
  const harness = AsyncResult.isSuccess(result) ? HARNESSES[result.value.id] : null
  const check: Pick<SetupCheckProps, "state" | "detail" | "fix"> =
    AsyncResult.isInitial(result) || result.waiting
      ? { state: "checking", detail: "" }
      : AsyncResult.isFailure(result)
        ? { state: "failed", detail: "ivin could not look for the agent." }
        : agentCheck(result.value)
  return { harness, check, refresh }
}
