import type { LineSheetProps, LineSheetRowProps } from "@ivin/plugin-api/ui"
import { Icon } from "@ivin/kit"
import type { ReactNode } from "react"
import "../action-sheet/action-sheet.css"
import "./line-sheet.css"

export type { LineSheetProps, LineSheetRowProps }

const SHOWN_MARKS = 6

function Mark({ muted = false, children }: { muted?: boolean | undefined; children: ReactNode }) {
  return (
    <span className="iv-line-sheet__mark" data-muted={muted || undefined}>
      {children}
    </span>
  )
}

function Item({ title, meta }: { title: string; meta?: ReactNode }) {
  return (
    <>
      <span className="iv-line-sheet__title" title={title}>
        {title}
      </span>
      {meta === undefined ? null : <span className="iv-line-sheet__meta">{meta}</span>}
    </>
  )
}

export function LineSheet({
  icon,
  label,
  marks = [],
  title,
  meta,
  attention,
  attentionTone = "attention",
  open = false,
  onOpenChange,
  onSelect,
  below,
  children,
  "data-testid": testId,
  lineTestId,
}: LineSheetProps & { readonly lineTestId?: string }) {
  const folds = onOpenChange !== undefined
  const more = marks.length - SHOWN_MARKS
  return (
    <div
      className="iv-action-sheet iv-line-sheet"
      data-tone="neutral"
      role="group"
      aria-label={label}
      data-testid={testId}
    >
      <button
        type="button"
        className="iv-line-sheet__line"
        aria-expanded={folds ? open : undefined}
        data-testid={lineTestId}
        onClick={() => (folds ? onOpenChange(!open) : onSelect?.())}
      >
        <span className="iv-line-sheet__icon">
          <Icon name={icon} size={14} />
        </span>
        <span className="iv-line-sheet__label">{label}</span>
        {!open && title !== undefined && (
          <>
            {marks.slice(0, 1).map(({ id, mark, muted }) => (
              <Mark key={id} muted={muted}>
                {mark}
              </Mark>
            ))}
            <Item title={title} meta={meta} />
          </>
        )}
        {!open && title === undefined && marks.length > 0 && (
          <span className="iv-line-sheet__marks">
            {marks.slice(0, SHOWN_MARKS).map(({ id, mark, muted }) => (
              <Mark key={id} muted={muted}>
                {mark}
              </Mark>
            ))}
            {more > 0 && <span className="iv-line-sheet__more">+{more}</span>}
          </span>
        )}
        {!open && attention !== undefined && (
          <span className="iv-line-sheet__attention" data-tone={attentionTone}>
            {attention}
          </span>
        )}
        {folds && (
          <span className="iv-line-sheet__chevron" data-open={open || undefined}>
            <Icon name="chevron-right" size={12} />
          </span>
        )}
      </button>
      {open && <div className="iv-line-sheet__list">{children}</div>}
      {below}
    </div>
  )
}

export function LineSheetRow({
  mark,
  muted,
  title,
  meta,
  onSelect,
  "data-testid": testId,
}: LineSheetRowProps) {
  return (
    <button type="button" className="iv-line-sheet__row" data-testid={testId} onClick={onSelect}>
      <Mark muted={muted}>{mark}</Mark>
      <Item title={title} meta={meta} />
    </button>
  )
}
