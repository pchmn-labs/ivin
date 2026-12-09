import { Button } from "../../../core/components/button/button.tsx"
import { Dialog } from "../../../core/components/dialog/dialog.tsx"
import type { useRestartToUpdate } from "../hooks/use-restart-to-update.ts"
import "./restart-dialog.css"

export function RestartDialog({ restart }: { restart: ReturnType<typeof useRestartToUpdate> }) {
  return (
    <Dialog
      open={restart.confirming}
      onOpenChange={restart.setConfirming}
      title={restart.prompt?.title ?? ""}
      description={restart.prompt?.description ?? ""}
      actions={
        <>
          <Button variant="secondary" onClick={() => restart.setConfirming(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={restart.confirm}>
            Restart and update
          </Button>
        </>
      }
    >
      <ul className="iv-restart-dialog__agents">
        {restart.running.map((session) => (
          <li key={session.id}>{session.title}</li>
        ))}
      </ul>
    </Dialog>
  )
}
