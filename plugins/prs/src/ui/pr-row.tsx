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
import { fallbackTitle, parsePrUrl, pillsOf, tileOf, type Pr } from "../rules/prs.ts"

const sourceOf = (pr: Pr) => {
  const parsed = parsePrUrl(pr.url)
  return parsed === undefined ? pr.url : `${parsed.repo} · #${parsed.number}`
}

export function PrRow({ pr }: { pr: Pr }) {
  const removeAnnotation = useRemoveAnnotation()
  const [failure, setFailure] = useState<ActionFailure | undefined>()
  const pills = pillsOf(pr)

  const remove = async () => {
    setFailure(undefined)
    for (const id of pr.annotationIds) {
      const failed = await removeAnnotation(id)
      if (failed !== undefined) {
        setFailure(failed)
        return
      }
    }
  }

  const tile = tileOf([pr])
  const at = pr.activityAt === undefined ? Number.NaN : Date.parse(pr.activityAt)
  return (
    <ListRow
      href={pr.url}
      framed
      body={
        <ReferenceSummary
          icon={tile.icon}
          tone={tile.tone}
          compact
          card={{
            source: sourceOf(pr),
            state: tile.label,
            title: pr.title ?? fallbackTitle(pr.url),
            ...(!Number.isNaN(at) && { updatedAt: { epochMilliseconds: at } }),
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
