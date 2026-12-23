import { useAtom, useAtomSet } from "@effect/atom-react"
import { useRef } from "react"
import { Button, Dialog } from "@ivin/kit"
import { closeProjectAtom } from "../../project/atoms/close-project.ts"
import { archiveSessionAtom } from "../atoms/archive-session.ts"
import { deleteSessionAtom } from "../atoms/delete-session.ts"
import { sessionConfirmationAtom } from "../atoms/session-confirmation.ts"
import { ConfirmationLists } from "./confirmation-lists.tsx"
import { confirmationText, type ConfirmationText } from "../rules/session-confirmation.ts"

const emptyText: ConfirmationText = { title: "", description: "", lists: [], confirm: "" }

export function SessionActionDialog() {
  const [pending, setPending] = useAtom(sessionConfirmationAtom)
  const archive = useAtomSet(archiveSessionAtom, { mode: "promiseExit" })
  const remove = useAtomSet(deleteSessionAtom, { mode: "promiseExit" })
  const closeProject = useAtomSet(closeProjectAtom)
  // The dialog keeps its text while it fades out.
  const shown = useRef(pending)
  if (pending !== null) shown.current = pending
  const close = () => setPending(null)
  const confirm = () => {
    if (!pending) return
    if (pending.action === "closeProject") closeProject(pending.project.path)
    else if (pending.action === "archiveAll" || pending.action === "deleteAll") {
      const run = pending.action === "archiveAll" ? archive : remove
      const { closed, sessions, onSettled } = pending
      const runAll = async () => {
        for (const { session } of sessions) {
          const done = run({ projectPath: session.projectPath, sessionId: session.id }).then(() =>
            onSettled?.(session),
          )
          // In turn for sessions with a tab: each answer brings the tab bar, and a late one would put a tab back.
          if (!closed) await done
        }
      }
      void runAll()
    } else {
      const target = { projectPath: pending.session.projectPath, sessionId: pending.session.id }
      const run = pending.action === "archive" ? archive : remove
      const { onSettled } = pending
      void run(target).then(() => onSettled?.())
    }
    close()
  }
  const text = shown.current === null ? emptyText : confirmationText(shown.current)
  return (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) close()
      }}
      title={text.title}
      description={text.description}
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm}>
            {text.confirm}
          </Button>
        </>
      }
    >
      <ConfirmationLists lists={text.lists} />
    </Dialog>
  )
}
