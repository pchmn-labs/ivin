import type { DisclosureProps } from "@ivin/plugin-api/ui"
import { useState } from "react"
import { Icon } from "../icon/icon.tsx"
import "./disclosure.css"

export type { DisclosureProps }

// `open` and `onOpenChange` keep the state outside, for a fold that outlives the component.
export function Disclosure({
  summary,
  children,
  defaultOpen = false,
  variant = "default",
  actions,
  lead,
  open: shownOpen,
  onOpenChange,
  "data-testid": testId,
}: DisclosureProps & { open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const [ownOpen, setOwnOpen] = useState(defaultOpen)
  const open = shownOpen ?? ownOpen
  const setOpen = (next: boolean) => {
    if (next === open) return
    setOwnOpen(next)
    onOpenChange?.(next)
  }
  const details = (
    <details
      className={
        variant === "default" ? "iv-disclosure" : `iv-disclosure iv-disclosure--${variant}`
      }
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      data-testid={testId}
    >
      <summary
        className="iv-disclosure__summary"
        // Chromium shows the focus ring on a clicked summary; only the keyboard should focus it.
        onMouseDown={(event) => event.preventDefault()}
      >
        {lead !== undefined ? (
          <span className="iv-disclosure__lead">
            <span className="iv-disclosure__lead-icon">{lead}</span>
            <span className="iv-disclosure__chevron">
              <Icon name="chevron-right" size={12} />
            </span>
          </span>
        ) : (
          variant !== "row" && (
            <span className="iv-disclosure__chevron">
              <Icon name="chevron-right" size={12} />
            </span>
          )
        )}
        {typeof summary === "function" ? summary(open) : summary}
      </summary>
      {open && <div className="iv-disclosure__body">{children}</div>}
    </details>
  )
  if (actions === undefined) return details
  // Outside the summary, so using them does not fold it, and outside the body, so they show while folded.
  return (
    <div className="iv-disclosure-frame" data-variant={variant}>
      {details}
      <div className="iv-disclosure-frame__actions">{actions}</div>
    </div>
  )
}
