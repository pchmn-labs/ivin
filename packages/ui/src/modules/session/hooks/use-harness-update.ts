import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { HarnessVersion } from "@ivin/contracts/server"
import { AsyncResult } from "effect/reactivity"
import { updateHarnessOf } from "../../server/atoms/harness-versions.ts"
import { harnessUpdateFailure } from "../rules/harness-update-failure.ts"

export const useHarnessUpdate = (version: HarnessVersion) => {
  const update = useAtomSet(updateHarnessOf(version.harness))
  const starting = useAtomValue(updateHarnessOf(version.harness))
  return {
    update: () => update(),
    failure: harnessUpdateFailure(
      AsyncResult.isFailure(starting) ? { ...version, failure: "update" } : version,
    ),
  }
}
