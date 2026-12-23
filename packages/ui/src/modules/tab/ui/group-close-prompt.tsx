import { useAtom } from "@effect/atom-react"
import { Button, Dialog } from "@ivin/kit"
import { ConfirmationLists } from "../../session/ui/confirmation-lists.tsx"
import { groupClosePromptAtom } from "../atoms/group-close-prompt.ts"
import { useCloseTabs } from "../hooks/use-close-group.ts"

export function GroupClosePrompt() {
  const [request, setRequest] = useAtom(groupClosePromptAtom)
  const closeTabs = useCloseTabs()
  const dismiss = () => setRequest(request === null ? null : { ...request, open: false })
  return (
    <Dialog
      open={request?.open ?? false}
      onOpenChange={(open) => !open && dismiss()}
      title={request?.text.title ?? ""}
      description={request?.text.description ?? ""}
      actions={
        <>
          <Button variant="secondary" onClick={dismiss}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (request === null) return
              dismiss()
              void closeTabs(request.tabs, true)
            }}
          >
            {request?.text.confirm}
          </Button>
        </>
      }
    >
      {request && <ConfirmationLists lists={request.text.lists} />}
    </Dialog>
  )
}
