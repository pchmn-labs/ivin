import type { FilePathProps } from "@ivin/plugin-api/ui"
import type { MouseEvent } from "react"
import { ErrorMessage } from "@ivin/kit"
import { folderOf } from "../../../core/components/file-changes/line-counts.tsx"
import { useOpenFileLink } from "../hooks/use-open-file-link.ts"
import { linesText } from "../rules/file-chip-label.ts"
import { useCopyAsWritten } from "./copy-as-written.ts"
import { FileChipContent, useFileIcons } from "./file-chip.tsx"
import "./file-path.css"

export function FilePath({ sessionId, path }: FilePathProps) {
  const fileIcons = useFileIcons()
  useCopyAsWritten()
  const { linkOf, openLink, failure } = useOpenFileLink(sessionId)
  const link = linkOf(path)
  if (link.kind === "none") return <span className="iv-file-path__text">{path}</span>
  const open = (event: MouseEvent) => {
    // Inside a row that folds, the click opens the file and leaves the row as it is.
    event.preventDefault()
    event.stopPropagation()
    openLink(path)
  }
  return (
    <span className="iv-file-path">
      <a
        className="iv-file-chip"
        data-copy={path}
        href={path}
        title={link.path + linesText(link.lines)}
        onClick={open}
      >
        <FileChipContent
          icons={fileIcons}
          path={link.path}
          lines={link.lines}
          folder={folderOf(link.path)}
        />
      </a>
      {failure && (
        <ErrorMessage message={failure.text} {...(failure.retry && { onRetry: failure.retry })} />
      )}
    </span>
  )
}
