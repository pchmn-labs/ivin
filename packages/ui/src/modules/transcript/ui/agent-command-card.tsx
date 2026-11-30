import { PreviewCard } from "@base-ui/react/preview-card"
import "./agent-command-card.css"

export interface CardAnchor {
  readonly getBoundingClientRect: () => DOMRect
}

export interface AgentCommandCardProps {
  readonly anchor: CardAnchor
  readonly name: string
  readonly argumentHint: string | null
  readonly description: string
  readonly tag: string
}

export default function AgentCommandCard({
  anchor,
  name,
  argumentHint,
  description,
  tag,
}: AgentCommandCardProps) {
  return (
    <PreviewCard.Root open>
      <PreviewCard.Portal>
        <PreviewCard.Positioner
          anchor={anchor}
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
        >
          <PreviewCard.Popup className="iv-agent-command-card" aria-hidden="true">
            <div className="iv-agent-command-card__head">
              <span className="iv-agent-command-card__name">{name}</span>
              {argumentHint !== null && (
                <span className="iv-agent-command-card__hint">{argumentHint}</span>
              )}
            </div>
            {description !== "" && (
              <p className="iv-agent-command-card__description">{description}</p>
            )}
            <div className="iv-agent-command-card__tag">{tag}</div>
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  )
}
