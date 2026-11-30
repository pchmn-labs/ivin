import { PreviewCard } from "@base-ui/react/preview-card"
import { useAtomValue } from "@effect/atom-react"
import type { ChangeChipProps } from "@ivin/plugin-api/ui"
import type { MouseEvent } from "react"
import { useOpenFileLink } from "../../../modules/file/hooks/use-open-file-link.ts"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { ErrorMessage } from "../error-message/error-message.tsx"
import { Icon } from "../icon/icon.tsx"
import { DiffText } from "./diff-text.tsx"
import { LineCounts, fileNameOf, folderOf } from "./line-counts.tsx"
import "./file-changes.css"

export function ChangeChip({ sessionId, path, added, removed, hunks, created }: ChangeChipProps) {
  const fileIcons = useAtomValue(fileIconsAtom)
  const { linkOf, openLink, failure } = useOpenFileLink(sessionId)
  const name = fileNameOf(path)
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
          render={
            <button
              type="button"
              className="iv-change-chip__chip"
              disabled={linkOf(path).kind === "none"}
              onClick={open}
            />
          }
        >
          <span className="iv-change-chip__icon" aria-hidden>
            {fileIconOf(fileIcons, { name, folder: false, open: false }) ?? (
              <Icon name="file" size={14} />
            )}
          </span>
          <span className="iv-change-chip__name">{name}</span>
          <span className="iv-change-chip__folder">{folderOf(path)}</span>
        </PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Positioner side="top" align="start" sideOffset={6} collisionPadding={8}>
            <PreviewCard.Popup className="iv-change-card" aria-label="Change preview">
              <div className="iv-change-card__label">Change preview</div>
              <div className="iv-change-card__head">
                <span className="iv-change-card__name">{name}</span>
                {created === true && <span className="iv-change-card__new">New file</span>}
                <LineCounts added={added} removed={removed} />
              </div>
              <DiffText hunks={hunks} />
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
      <LineCounts added={added} removed={removed} />
      {failure && (
        <ErrorMessage message={failure.text} {...(failure.retry && { onRetry: failure.retry })} />
      )}
    </span>
  )
}
