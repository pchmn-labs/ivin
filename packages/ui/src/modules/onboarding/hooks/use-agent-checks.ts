import { useAtomRefresh, useAtomValue } from "@effect/atom-react"
import type { SetupCheckProps } from "@ivin/plugin-api/ui"
import { AsyncResult } from "effect/reactivity"
import { listHarnessesAtom } from "../../server/atoms/list-harnesses.ts"
import { agentCheck } from "../rules/agent-check.ts"

type Check = Pick<SetupCheckProps, "state" | "detail" | "fix">

export const useAgentChecks = () => {
  const result = useAtomValue(listHarnessesAtom)
  const refresh = useAtomRefresh(listHarnessesAtom)
  const checking = AsyncResult.isInitial(result) || result.waiting
  const agents = AsyncResult.isSuccess(result)
    ? result.value.harnesses.map(({ id, program }) => ({
        harness: id,
        check: checking
          ? ({ state: "checking", detail: "" } satisfies Check)
          : agentCheck({ id, program }),
      }))
    : []
  const state: SetupCheckProps["state"] = checking
    ? "checking"
    : AsyncResult.isFailure(result)
      ? "failed"
      : agents.some(({ check }) => check.state === "ready")
        ? "ready"
        : "missing"
  return { agents, state, refresh }
}
