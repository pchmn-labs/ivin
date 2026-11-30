import { useAtomValue } from "@effect/atom-react"
import { Button } from "../../../core/components/button/button.tsx"
import { Dialog } from "../../../core/components/dialog/dialog.tsx"
import { closeConfirmationAtom } from "../atoms/close-confirmation.ts"

export function CloseConfirmation() {
  const pending = useAtomValue(closeConfirmationAtom)
  return (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => !open && pending?.settle(false)}
      title={pending?.confirmation.title ?? ""}
      {...(pending?.confirmation.description !== undefined && {
        description: pending.confirmation.description,
      })}
      actions={
        pending && (
          <>
            <Button variant="secondary" onClick={() => pending.settle(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => pending.settle(true)}>
              {pending.confirmation.confirmLabel}
            </Button>
          </>
        )
      }
    />
  )
}
