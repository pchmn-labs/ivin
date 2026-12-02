import { pillsOf, tileOf, type Pr } from "../rules/work-items.ts"
import { WorkItemRow } from "./work-item-row.tsx"

export function PrRow({ pr, related = false }: { pr: Pr; related?: boolean }) {
  return (
    <WorkItemRow
      url={pr.url}
      title={pr.title}
      tile={tileOf([pr])}
      annotationIds={pr.annotationIds}
      activityAt={pr.activityAt}
      pills={related ? [] : pillsOf(pr)}
      related={related}
    />
  )
}
