import { Button, Icon } from "@ivin/kit"
import type { ReactNode } from "react"
import { Text } from "../../../core/components/text/text.tsx"
import "./folded-setting.css"

export function FoldChevron({ open }: { open: boolean }) {
  return (
    <span className="iv-folded-setting__chevron" data-open={open || undefined} aria-hidden="true">
      <Icon name="chevron-right" size={12} />
    </span>
  )
}

// A row of the settings page whose title line, which alone is clickable, unfolds what it holds.
export function FoldedSetting({
  title,
  count,
  open,
  onOpenChange,
  bodyId,
  describedBy,
  nested,
  head,
  children,
  foot,
}: {
  title: string
  // Shown while folded.
  count: string
  open: boolean
  onOpenChange: (open: boolean) => void
  bodyId: string
  describedBy?: string
  nested?: boolean | undefined
  head: ReactNode
  children: ReactNode
  foot?: ReactNode
}) {
  return (
    <li className="iv-settings-page__setting" data-nested={nested || undefined}>
      <div className="iv-folded-setting">
        <button
          type="button"
          className="iv-folded-setting__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-describedby={describedBy}
          onClick={() => onOpenChange(!open)}
        >
          <Text weight="medium">{title}</Text>
          <span className="iv-folded-setting__count">
            {!open && count}
            <FoldChevron open={open} />
          </span>
        </button>
        {head}
        {/* Hidden rather than removed, so folding keeps what is being typed. */}
        <div id={bodyId} className="iv-folded-setting__body" hidden={!open}>
          {children}
        </div>
        {foot}
      </div>
    </li>
  )
}

// Below the box of lines, where it cannot be taken for one of them.
export function AddLineButton({
  disabled = false,
  onClick,
  children,
}: {
  disabled?: boolean
  onClick: () => void
  children: string
}) {
  return (
    <div className="iv-folded-setting__add">
      <Button variant="ghost" icon="plus" disabled={disabled} onClick={onClick}>
        {children}
      </Button>
    </div>
  )
}
