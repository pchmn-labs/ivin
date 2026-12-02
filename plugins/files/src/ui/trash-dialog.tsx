import { useRef } from "react"
import { Button, Dialog, Text } from "@ivin/plugin-api/ui"
import { nameOf } from "../rules/paths.ts"

export function TrashDialog({
  paths,
  onCancel,
  onConfirm,
}: {
  paths: ReadonlyArray<string> | null
  onCancel: () => void
  onConfirm: () => void
}) {
  // The dialog keeps its text while it fades out.
  const shown = useRef(paths)
  if (paths !== null) shown.current = paths
  const last = shown.current ?? []
  const title =
    last.length === 1
      ? `Move “${nameOf(last[0] as string)}” to the trash?`
      : `Move ${last.length} items to the trash?`
  return (
    <Dialog
      open={paths !== null}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
      title={title}
      description="You can restore them from the trash."
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            Move to trash
          </Button>
        </>
      }
    >
      {last.length > 1 && (
        <Text size="xs" tone="faint" mono preWrap>
          {last.join("\n")}
        </Text>
      )}
    </Dialog>
  )
}
