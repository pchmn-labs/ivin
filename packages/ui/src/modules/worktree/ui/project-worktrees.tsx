import { lazy, useState } from "react"
import { LazyOnOpen } from "@ivin/kit"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"

const WorktreesDialog = lazy(() =>
  import("./worktrees-dialog.tsx").then((m) => ({ default: m.WorktreesDialog })),
)

export function ProjectWorktrees({ projectPath }: { projectPath: string }) {
  const [open, setOpen] = useState(false)
  // A key per opening: the list is read anew, and nothing stays checked from the last one.
  const [opening, setOpening] = useState(0)
  useCommandHandler("project.showWorktrees", () => {
    if (open) return
    setOpening((n) => n + 1)
    setOpen(true)
  })
  return (
    <LazyOnOpen open={open}>
      <WorktreesDialog
        key={opening}
        projectPath={projectPath}
        open={open}
        onClose={() => setOpen(false)}
      />
    </LazyOnOpen>
  )
}
