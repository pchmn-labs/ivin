import { useAtomValue } from "@effect/atom-react"
import { Icon } from "@ivin/kit"
import type { ReactNode } from "react"
import { fileIconsAtom } from "../../plugin/atoms/contributions.ts"
import { fileIconOf } from "../../plugin/rules/file-icon.ts"
import { linesText } from "../rules/file-chip-label.ts"
import type { LineRange } from "../rules/file-link.ts"
import { fileName } from "../rules/file-name.ts"
import "./file-chip.css"

export type FileIcons = ReturnType<typeof useFileIcons>

export const useFileIcons = () => useAtomValue(fileIconsAtom)

export function FileIcon({ icons, name }: { icons: FileIcons; name: string }) {
  return (
    <span className="iv-path-chip__icon" aria-hidden>
      {fileIconOf(icons, { name, folder: false, open: false }) ?? <Icon name="file" size={14} />}
    </span>
  )
}

// What goes inside an element with the `iv-path-chip` class: the icon, the label, its lines, its folder.
export function FileChipContent({
  icons,
  path,
  label = fileName(path),
  lines,
  folder,
}: {
  icons: FileIcons
  path: string
  label?: string
  lines?: LineRange | undefined
  folder?: ReactNode
}) {
  return (
    <>
      <FileIcon icons={icons} name={fileName(path)} />
      <span className="iv-path-chip__name">
        {label}
        {lines && <span className="iv-path-chip__lines">{linesText(lines)}</span>}
      </span>
      {folder !== undefined && <span className="iv-path-chip__folder">{folder}</span>}
    </>
  )
}
