import { useAtomValue } from "@effect/atom-react"
import type { Harness } from "@ivin/contracts/harness"
import { useState } from "react"
import { harnessVersionsAtom } from "../../server/atoms/harness-versions.ts"

export const useAgentUpdates = () => {
  const versions = useAtomValue(harnessVersionsAtom)
  const outdated = versions.filter(({ available }) => available !== null)
  // An open list keeps its agents, so one just updated does not vanish under the pointer.
  const [opened, setOpened] = useState<ReadonlyArray<Harness> | null>(null)
  return {
    listed: opened === null ? outdated : versions.filter(({ harness }) => opened.includes(harness)),
    pending: outdated.length > 0,
    open: opened !== null,
    setOpen: (open: boolean) => setOpened(open ? outdated.map(({ harness }) => harness) : null),
  }
}

export type AgentUpdates = ReturnType<typeof useAgentUpdates>
