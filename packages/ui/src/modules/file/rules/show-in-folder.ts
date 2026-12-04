import { isSafeToOpenWithSystem } from "@ivin/contracts/safe-file"
import type { CoreMenuItem } from "../../../core/components/menu/menu.tsx"

export const showInFolderLabel = (platform: string): string =>
  platform === "darwin"
    ? "Show in Finder"
    : platform === "win32"
      ? "Show in File Explorer"
      : "Show in Folder"

export const absoluteFilePath = (workingFolder: string, path: string): string =>
  path.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(path)
    ? path
    : `${workingFolder.replace(/[\\/]$/, "")}/${path}`

export const fileOpeningItems = (
  platform: string | undefined,
  path: string,
  open: () => void,
  show: () => void,
): ReadonlyArray<CoreMenuItem> =>
  platform === undefined
    ? []
    : [
        ...(isSafeToOpenWithSystem(path)
          ? [{ label: "Open with default app", icon: "external-link" as const, onSelect: open }]
          : []),
        { label: showInFolderLabel(platform), icon: "folder-open", onSelect: show },
      ]

export const trashName = (platform: string): string =>
  platform === "win32" ? "the Recycle Bin" : "the Trash"
