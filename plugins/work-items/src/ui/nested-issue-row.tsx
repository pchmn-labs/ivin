import { useIssueLookup } from "../hooks/use-issue-lookup.ts"
import { issueTileOf, type Issue, type NestedIssue } from "../rules/work-items.ts"
import { WorkItemRow } from "./work-item-row.tsx"

interface NestedIssueRowProps {
  readonly sessionId: string
  readonly nested: NestedIssue
  readonly linked: Issue | undefined
}

export function NestedIssueRow({ sessionId, nested, linked }: NestedIssueRowProps) {
  const known = linked?.title !== undefined && linked.state !== undefined
  const found = useIssueLookup(sessionId, nested.url, !known)
  const title = linked?.title ?? found?.title
  const state = linked?.state ?? found?.state
  return (
    <WorkItemRow
      url={nested.url}
      title={title}
      tile={issueTileOf({ ...(state !== undefined && { state }) } as Issue)}
      annotationIds={linked?.annotationIds ?? []}
      verb={nested.verb}
      related
      indented
    />
  )
}
