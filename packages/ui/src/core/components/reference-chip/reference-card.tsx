import { PreviewCard } from "@base-ui/react/preview-card"
import type { ReferenceChipProps } from "@ivin/plugin-api/ui"
import { RelativeTime } from "../../../modules/session/ui/relative-time.tsx"
import { Icon } from "../icon/icon.tsx"
import { Pill } from "../pill/pill.tsx"

export function ReferenceCard({
  card,
  icon,
  tone,
}: Pick<ReferenceChipProps, "card" | "icon" | "tone">) {
  const byline = card.author !== undefined || card.updatedAt !== undefined
  return (
    <PreviewCard.Portal>
      <PreviewCard.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={8}>
        <PreviewCard.Popup className="iv-reference-card" aria-label={card.title}>
          <div className="iv-reference-card__head">
            <span className="iv-reference-card__icon" data-tone={tone}>
              <Icon name={icon} size={14} />
            </span>
            <span className="iv-reference-card__source">{card.source}</span>
            <Pill tone={card.state.tone}>{card.state.label}</Pill>
          </div>
          <p className="iv-reference-card__title">{card.title}</p>
          {card.excerpt !== undefined && card.excerpt !== "" && (
            <p className="iv-reference-card__excerpt">{card.excerpt}</p>
          )}
          {byline && (
            <p className="iv-reference-card__byline">
              {card.author}
              {card.author !== undefined && card.updatedAt !== undefined && " · "}
              {card.updatedAt !== undefined && (
                <>
                  Updated <RelativeTime at={card.updatedAt} />
                </>
              )}
            </p>
          )}
          {card.tags !== undefined && card.tags.length > 0 && (
            <div className="iv-reference-card__tags">
              {card.tags.map((tag) => (
                <Pill key={tag} tone="muted">
                  {tag}
                </Pill>
              ))}
            </div>
          )}
          {card.hint !== undefined && (
            <p className="iv-reference-card__hint">
              <Icon name="external-link" size={12} />
              {card.hint}
            </p>
          )}
        </PreviewCard.Popup>
      </PreviewCard.Positioner>
    </PreviewCard.Portal>
  )
}
