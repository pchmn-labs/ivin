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
import {
  fallbackTitle,
  issueTileOf,
  parseWorkItemUrl,
  pillsOf,
  tileOf,
  type Issue,
  type Pr,
  type Tile,
} from "../rules/work-items.ts"

interface RowProps {
  readonly url: string
  readonly title?: string | undefined
  readonly tile: Tile
  readonly annotationIds: ReadonlyArray<string>
  readonly activityAt?: string | undefined
  readonly pills?: ReturnType<typeof pillsOf>
  readonly related?: boolean | undefined
}

const sourceOf = (url: string, related: boolean) => {
  const parsed = parseWorkItemUrl(url)
  if (parsed === undefined) return url
  return related ? `#${parsed.number}` : `${parsed.repo} · #${parsed.number}`
}

function Row({
  url,
  title,
  tile,
  annotationIds,
  activityAt,
  pills = [],
  related = false,
}: RowProps) {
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
      body={
        <ReferenceSummary
          icon={tile.icon}
          tone={tile.tone}
          compact
          card={{
            source: sourceOf(url, related),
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
        <IconButton
          icon="x"
          label="Remove from this session"
          size="sm"
          onClick={() => void remove()}
        />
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

export function PrRow({ pr, related = false }: { pr: Pr; related?: boolean }) {
  return (
    <Row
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

export function IssueRow({ issue, related = false }: { issue: Issue; related?: boolean }) {
  return (
    <Row
      url={issue.url}
      title={issue.title}
      tile={issueTileOf(issue)}
      annotationIds={issue.annotationIds}
      activityAt={issue.activityAt}
      related={related}
    />
  )
}
