import { useMemo } from "react"
import { useAnnotations } from "@ivin/plugin-api/ui"
import { groupIssues, groupPrs, workItemsOf } from "../rules/work-items.ts"

export const useWorkItems = (sessionId: string) => {
  const prAnnotations = useAnnotations(sessionId, "pr")
  const issueAnnotations = useAnnotations(sessionId, "issue")
  return useMemo(
    () =>
      workItemsOf(
        groupPrs(prAnnotations.map(({ id, data }) => ({ id, data }))),
        groupIssues(issueAnnotations.map(({ id, data }) => ({ id, data }))),
      ),
    [prAnnotations, issueAnnotations],
  )
}
