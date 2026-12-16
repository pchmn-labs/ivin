import type { ListSectionProps } from "@ivin/plugin-api/ui"
import { LoadingRows } from "../loading-rows/loading-rows.tsx"
import "./list-section.css"

export type { ListSectionProps }

export function ListSection({
  label,
  count,
  attention = false,
  hideLabel = false,
  loading = false,
  actions,
  "data-testid": testId,
  children,
}: ListSectionProps) {
  const heading = (
    <h2
      className={hideLabel ? "iv-visually-hidden" : "iv-list-section__label"}
      data-attention={attention || undefined}
    >
      {label}
      {count === undefined ? null : (
        <>
          {hideLabel && " "}
          <span className="iv-list-section__count">{count}</span>
        </>
      )}
    </h2>
  )
  return (
    <section
      className="iv-list-section"
      aria-label={label}
      aria-busy={loading || undefined}
      data-testid={testId}
    >
      {actions === undefined ? (
        heading
      ) : (
        <div className="iv-list-section__head">
          {heading}
          <div className="iv-list-section__actions">{actions}</div>
        </div>
      )}
      {loading ? <LoadingRows /> : <ul className="iv-list-section__rows">{children}</ul>}
    </section>
  )
}
