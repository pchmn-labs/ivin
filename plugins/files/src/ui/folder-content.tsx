import { EmptyMessage, ErrorMessage, Tree, type ActionFailure } from "@ivin/plugin-api/ui"
import { FOLDER_DELETED } from "../rules/messages.ts"
import type { FolderState, FolderTree } from "../rules/folder-tree.ts"
import type { useEntryActions } from "../hooks/use-entry-actions.ts"
import { EntryFooter } from "./entry-footer.tsx"
import { OpenFailure } from "./open-failure.tsx"
import { TrashDialog } from "./trash-dialog.tsx"

export function FolderContent({
  tree,
  load,
  toggle,
  openFailure,
  open,
  revealId,
  actions,
}: {
  tree: FolderTree
  load: (path: string) => void
  toggle: (path: string) => void
  openFailure: ({ path: string } & ActionFailure) | null
  open: (path: string) => Promise<void>
  revealId: string | null
  actions: ReturnType<typeof useEntryActions>
}) {
  const root: FolderState | undefined = tree.folders.get("")
  if (root?.kind === "deleted") {
    return <EmptyMessage>{FOLDER_DELETED}</EmptyMessage>
  }
  if (root?.kind === "failed") {
    return (
      <ErrorMessage
        message={root.failure.text}
        {...(root.failure.retryable && { onRetry: () => load("") })}
      />
    )
  }
  if (root?.kind === "listed" && actions.rows.length === 0) {
    return <EmptyMessage>This folder is empty.</EmptyMessage>
  }

  const failedFolders: Array<{ path: string; text: string; retryable: boolean }> = []
  for (const [path, state] of tree.folders)
    if (state.kind === "failed" && tree.open.has(path))
      failedFolders.push({ path, ...state.failure })
  return (
    <>
      {failedFolders.map(({ path, text, retryable }) => (
        <ErrorMessage key={path} message={text} {...(retryable && { onRetry: () => load(path) })} />
      ))}
      <OpenFailure failure={openFailure} open={open} />
      <Tree
        label="Files"
        rows={actions.rows}
        onToggle={toggle}
        onOpen={(path) => void open(path)}
        revealId={revealId}
        contextMenu={actions.menu}
        onSelectionChange={actions.onSelectionChange}
        onFocusChange={actions.onFocusChange}
        edit={actions.edit}
        footer={
          actions.problem === null && actions.failure === null ? null : (
            <EntryFooter
              problem={actions.problem}
              failure={actions.failure}
              onDismiss={actions.dismissFailure}
            />
          )
        }
      />
      <TrashDialog
        paths={actions.trashing}
        onCancel={actions.cancelTrash}
        onConfirm={actions.confirmTrash}
      />
    </>
  )
}
