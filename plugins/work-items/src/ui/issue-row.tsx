import { issueTileOf, type Issue } from "../rules/work-items.ts"
import { WorkItemRow } from "./work-item-row.tsx"

export function IssueRow({ issue, related = false }: { issue: Issue; related?: boolean }) {
  return (
    <WorkItemRow
      url={issue.url}
      title={issue.title}
      tile={issueTileOf(issue)}
      annotationIds={issue.annotationIds}
      activityAt={issue.activityAt}
      related={related}
    />
  )
}
