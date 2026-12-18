import { useAtomValue } from "@effect/atom-react"
import { Button, Dialog } from "@ivin/kit"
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
