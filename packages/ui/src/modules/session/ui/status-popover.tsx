import { Popover } from "@base-ui/react/popover"
import type { StatusPopoverProps } from "@ivin/plugin-api/ui"
import { Icon, Tooltip } from "@ivin/kit"
import { useState } from "react"
import "./status-popover.css"

export function StatusPopover({
  label,
  icon,
  text,
  tone,
  tooltip,
  children,
  "data-testid": testId,
}: StatusPopoverProps) {
  const [open, setOpen] = useState(false)
  const trigger = (
    <Popover.Trigger
      render={
        <button
          type="button"
          className="iv-status-popover__trigger"
          aria-label={label}
          data-tone={tone}
          data-testid={testId}
        >
          {icon === undefined ? null : <Icon name={icon} size={12} />}
          {text}
        </button>
      }
    />
  )
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {tooltip === undefined ? (
        trigger
      ) : (
        <Tooltip content={tooltip} disabled={open}>
          {trigger}
        </Tooltip>
      )}
      <Popover.Portal>
        <Popover.Positioner side="top" align="end" sideOffset={6} collisionPadding={8}>
          <Popover.Popup className="iv-status-popover" aria-label={label}>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
