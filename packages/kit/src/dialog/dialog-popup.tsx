import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import type { FocusedDialogProps } from "./dialog.tsx"
import "./dialog.css"

export default function DialogPopup({
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  initialFocus,
}: FocusedDialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="iv-dialog__backdrop" />
        <BaseDialog.Popup
          className="iv-dialog"
          {...(initialFocus !== undefined && { initialFocus: () => initialFocus() ?? true })}
        >
          <BaseDialog.Title className="iv-dialog__title">{title}</BaseDialog.Title>
          {description === undefined ? null : (
            <BaseDialog.Description className="iv-dialog__description">
              {description}
            </BaseDialog.Description>
          )}
          {children === undefined ? null : <div className="iv-dialog__body">{children}</div>}
          {actions === undefined ? null : <div className="iv-dialog__actions">{actions}</div>}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
