import { PreviewCard } from "@base-ui/react/preview-card"
import type { ChangeChipProps } from "@ivin/plugin-api/ui"
import type { MouseEvent } from "react"
import { useOpenFileLink } from "../../../modules/file/hooks/use-open-file-link.ts"
import { FileChipContent, useFileIcons } from "../../../modules/file/ui/file-chip.tsx"
import { ErrorMessage } from "@ivin/kit"
import { ChangeCard } from "./change-card.tsx"
import { LineCounts, folderOf } from "./line-counts.tsx"
import "./file-changes.css"

export function ChangeChip({ sessionId, path, added, removed, hunks, created }: ChangeChipProps) {
  const fileIcons = useFileIcons()
  const { openLink, failure } = useOpenFileLink(sessionId)
  const open = (event: MouseEvent) => {
    // Inside a row that folds, the click opens the file and leaves the row as it is.
    event.stopPropagation()
    openLink(path)
  }
  return (
    <span className="iv-change-chip">
      <PreviewCard.Root>
        <PreviewCard.Trigger
          delay={300}
          closeDelay={150}
          render={<button type="button" className="iv-path-chip" onClick={open} />}
        >
          <FileChipContent icons={fileIcons} path={path} folder={folderOf(path)} />
        </PreviewCard.Trigger>
        <ChangeCard path={path} added={added} removed={removed} hunks={hunks} created={created} />
      </PreviewCard.Root>
      <LineCounts added={added} removed={removed} />
      {failure && (
        <ErrorMessage message={failure.text} {...(failure.retry && { onRetry: failure.retry })} />
      )}
    </span>
  )
}
