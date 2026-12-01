import type { ReferenceSummaryProps } from "@ivin/plugin-api/ui"
import { RelativeTime } from "../../../modules/session/ui/relative-time.tsx"
import { Pill } from "../pill/pill.tsx"
import { StatusTile } from "../status-tile/status-tile.tsx"
import "../../theme/tones.css"
import "./reference-summary.css"

export type { ReferenceSummaryProps }

export function ReferenceSummary({ icon, tone, card, compact, children }: ReferenceSummaryProps) {
  const timeInHead = compact === true && card.updatedAt !== undefined
  const byline = card.author !== undefined || (card.updatedAt !== undefined && !timeInHead)
  return (
    <span className="iv-reference-summary" data-compact={compact || undefined}>
      <span className="iv-reference-summary__head">
        <StatusTile icon={icon} tone={tone} label={card.state} />
        <span className="iv-reference-summary__source">{card.source}</span>
        {timeInHead && (
          <span className="iv-reference-summary__updated">
            <RelativeTime at={card.updatedAt} />
          </span>
        )}
      </span>
      <span className="iv-reference-summary__title">{card.title}</span>
      {card.excerpt !== undefined && card.excerpt !== "" && (
        <span className="iv-reference-summary__excerpt">{card.excerpt}</span>
      )}
      {byline && (
        <span className="iv-reference-summary__byline">
          {card.author}
          {card.author !== undefined && card.updatedAt !== undefined && !timeInHead && " · "}
          {card.updatedAt !== undefined && !timeInHead && (
            <>
              Updated <RelativeTime at={card.updatedAt} />
            </>
          )}
        </span>
      )}
      {card.tags !== undefined && card.tags.length > 0 && (
        <span className="iv-reference-summary__pills">
          {card.tags.map((tag) => (
            <Pill key={tag} tone="muted">
              {tag}
            </Pill>
          ))}
        </span>
      )}
      {children !== undefined && <span className="iv-reference-summary__pills">{children}</span>}
    </span>
  )
}
