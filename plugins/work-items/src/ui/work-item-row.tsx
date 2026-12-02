import { useState } from "react"
import {
  ErrorMessage,
  IconButton,
  ListRow,
  Pill,
  ReferenceSummary,
  useRemoveAnnotation,
  type ActionFailure,
} from "@ivin/plugin-api/ui"
import { fallbackTitle, parseWorkItemUrl, type PillSpec, type Tile } from "../rules/work-items.ts"

interface WorkItemRowProps {
  readonly url: string
  readonly title?: string | undefined
  readonly tile: Tile
  readonly annotationIds: ReadonlyArray<string>
  readonly activityAt?: string | undefined
  readonly pills?: ReadonlyArray<PillSpec>
  readonly related?: boolean | undefined
  readonly verb?: string
  readonly indented?: boolean
}

const sourceOf = (url: string, related: boolean, verb: string | undefined) => {
  const parsed = parseWorkItemUrl(url)
  if (parsed === undefined) return url
  const short = related ? `#${parsed.number}` : `${parsed.repo} · #${parsed.number}`
  return verb === undefined ? short : `${verb} ${short}`
}

export function WorkItemRow({
  url,
  title,
  tile,
  annotationIds,
  activityAt,
  pills = [],
  related = false,
  verb,
  indented = false,
}: WorkItemRowProps) {
  const removeAnnotation = useRemoveAnnotation()
  const [failure, setFailure] = useState<ActionFailure | undefined>()

  const remove = async () => {
    setFailure(undefined)
    for (const id of annotationIds) {
      const failed = await removeAnnotation(id)
      if (failed !== undefined) {
        setFailure(failed)
        return
      }
    }
  }

  const at = activityAt === undefined ? Number.NaN : Date.parse(activityAt)
  return (
    <ListRow
      href={url}
      indented={indented}
      body={
        <ReferenceSummary
          icon={tile.icon}
          tone={tile.tone}
          compact
          card={{
            source: sourceOf(url, related, verb),
            state: tile.label,
            title: title ?? fallbackTitle(url),
            ...(!related && !Number.isNaN(at) && { updatedAt: { epochMilliseconds: at } }),
          }}
        >
          {pills.length === 0
            ? undefined
            : pills.map((pill) => (
                <Pill
                  key={pill.text}
                  tone={pill.tone}
                  {...(pill.icon !== undefined && { icon: pill.icon })}
                  {...(pill.status !== undefined && { status: pill.status })}
                >
                  {pill.text}
                </Pill>
              ))}
        </ReferenceSummary>
      }
      actions={
        annotationIds.length === 0 ? undefined : (
          <IconButton
            icon="x"
            label="Remove from this session"
            size="sm"
            onClick={() => void remove()}
          />
        )
      }
      {...(failure !== undefined && {
        below: (
          <ErrorMessage
            message={failure.text}
            {...(failure.retryable && { onRetry: () => void remove() })}
          />
        ),
      })}
    />
  )
}
