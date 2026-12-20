import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible"
import type { ReactNode } from "react"
import { Icon } from "@ivin/kit"
import "./collapsible.css"

export interface CollapsibleProps {
  // The button's content, after its chevron.
  readonly trigger: ReactNode
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly children?: ReactNode
}

export function Collapsible({
  trigger,
  open,
  defaultOpen,
  onOpenChange,
  children,
}: CollapsibleProps) {
  return (
    <BaseCollapsible.Root
      className="iv-collapsible"
      {...(open !== undefined && { open })}
      {...(defaultOpen !== undefined && { defaultOpen })}
      {...(onOpenChange !== undefined && { onOpenChange: (next: boolean) => onOpenChange(next) })}
    >
      <BaseCollapsible.Trigger className="iv-collapsible__trigger">
        <span className="iv-collapsible__chevron" aria-hidden="true">
          <Icon name="chevron-right" size={12} />
        </span>
        {trigger}
      </BaseCollapsible.Trigger>
      <BaseCollapsible.Panel className="iv-collapsible__panel">{children}</BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  )
}
