import { useAtom, useAtomSet } from "@effect/atom-react"
import { Button, Dialog } from "@ivin/kit"
import { ConfirmationLists } from "../../session/ui/confirmation-lists.tsx"
import { closeTabAtom } from "../atoms/close-tab.ts"
import { tabClosePromptAtom } from "../atoms/tab-close-prompt.ts"
import { closePrompt } from "../rules/close-prompt.ts"

export function TabClosePrompt() {
  const [request, setRequest] = useAtom(tabClosePromptAtom)
  const closeTab = useAtomSet(closeTabAtom)
  const prompt = request === null ? null : closePrompt(request.closing)
  const dismiss = () => setRequest(request === null ? null : { ...request, open: false })
  return (
    <Dialog
      open={request?.open ?? false}
      onOpenChange={(open) => !open && dismiss()}
      title={prompt?.title ?? ""}
      description={prompt?.description ?? ""}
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
              closeTab({
                projectPath: request.projectPath,
                sessionId: request.sessionId,
                discardEdits: true,
              })
            }}
          >
            {prompt?.confirm}
          </Button>
        </>
      }
    >
      {prompt && <ConfirmationLists lists={prompt.lists} />}
    </Dialog>
  )
}
