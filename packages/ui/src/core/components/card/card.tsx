import type { CardGridProps, CardProps } from "@ivin/plugin-api/ui"
import { Text } from "../text/text.tsx"
import "./card.css"

export type { CardGridProps, CardProps }

export function Card({
  tone = "plain",
  leading,
  title,
  description,
  footer,
  actions,
  onSelect,
  "data-testid": testId,
}: CardProps) {
  return (
    <article className="iv-card" data-tone={tone} data-testid={testId}>
      <button type="button" className="iv-card__open" onClick={onSelect}>
        {leading === undefined ? null : <span className="iv-card__leading">{leading}</span>}
        <Text weight="semibold">{title}</Text>
        {description === undefined ? null : (
          <Text size="sm" tone="muted" lines={2}>
            {description}
          </Text>
        )}
      </button>
      {footer === undefined ? null : <footer className="iv-card__footer">{footer}</footer>}
      {actions === undefined ? null : <span className="iv-card__actions">{actions}</span>}
    </article>
  )
}

export function CardGrid({ label, children }: CardGridProps) {
  return (
    <section className="iv-card-grid">
      <Text as="p" size="xs" tone="faint" weight="medium">
        {label}
      </Text>
      <div className="iv-card-grid__cards">{children}</div>
    </section>
  )
}
