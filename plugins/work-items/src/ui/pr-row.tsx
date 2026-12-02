import type { ReactNode } from "react"
import { pillsOf, tileOf, type Pr } from "../rules/work-items.ts"
import { WorkItemRow } from "./work-item-row.tsx"

export function PrRow({
  pr,
  related = false,
  below,
}: {
  pr: Pr
  related?: boolean
  below?: ReactNode
}) {
  return (
    <WorkItemRow
      url={pr.url}
      title={pr.title}
      tile={tileOf([pr])}
      annotationIds={pr.annotationIds}
      activityAt={pr.activityAt}
      pills={related ? [] : pillsOf(pr)}
      related={related}
      below={below}
    />
  )
}
