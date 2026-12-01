import { PreviewCard } from "@base-ui/react/preview-card"
import { useAtomValue } from "@effect/atom-react"
import type { ChangeChipProps } from "@ivin/plugin-api/ui"
import { fileName } from "../../../modules/file/rules/file-name.ts"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { Icon } from "../icon/icon.tsx"
import { DiffText } from "./diff-text.tsx"
import { LineCounts } from "./line-counts.tsx"
import "./file-changes.css"

export function ChangeCard({
  path,
  added,
  removed,
  hunks,
  created,
}: Omit<ChangeChipProps, "sessionId">) {
  const fileIcons = useAtomValue(fileIconsAtom)
  const name = fileName(path)
  return (
    <PreviewCard.Portal>
      <PreviewCard.Positioner side="top" align="start" sideOffset={6} collisionPadding={8}>
        <PreviewCard.Popup className="iv-change-card" aria-label="Change preview">
          <div className="iv-change-card__head">
            <span className="iv-change-chip__icon" aria-hidden>
              {fileIconOf(fileIcons, { name, folder: false, open: false }) ?? (
                <Icon name="file" size={14} />
              )}
            </span>
            <span className="iv-change-card__name">{name}</span>
            {created === true && <span className="iv-change-card__new">New file</span>}
            <LineCounts added={added} removed={removed} />
          </div>
          <DiffText hunks={hunks} />
        </PreviewCard.Popup>
      </PreviewCard.Positioner>
    </PreviewCard.Portal>
  )
}
