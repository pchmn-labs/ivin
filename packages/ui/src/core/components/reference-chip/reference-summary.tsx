import type { ReferenceSummaryProps } from "@ivin/plugin-api/ui"
import { RelativeTime } from "../../../modules/session/ui/relative-time.tsx"
import { ForgeLabel } from "../forge-label/forge-label.tsx"
import { StatusTile } from "../status-tile/status-tile.tsx"
import "../../theme/tones.css"
import "./reference-summary.css"

export type { ReferenceSummaryProps }

export function ReferenceSummary({ icon, tone, card, compact, children }: ReferenceSummaryProps) {
  const timeInHead = compact === true && card.updatedAt !== undefined
  const bylineTime = card.updatedAt !== undefined && !timeInHead
  const byline = card.author !== undefined || bylineTime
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
          {card.author !== undefined && bylineTime && " · "}
          {bylineTime && (
            <>
              Updated <RelativeTime at={card.updatedAt} />
            </>
          )}
        </span>
      )}
      {card.labels !== undefined && card.labels.length > 0 && (
        <span className="iv-reference-summary__pills">
          {card.labels.map((label) => (
            <ForgeLabel key={label.name} color={label.color}>
              {label.name}
            </ForgeLabel>
          ))}
        </span>
      )}
      {children !== undefined && <span className="iv-reference-summary__pills">{children}</span>}
    </span>
  )
}
