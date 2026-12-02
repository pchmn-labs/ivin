import type { CoreMenuItem } from "../../../core/components/menu/menu.tsx"

export const showInFolderLabel = (platform: string): string =>
  platform === "darwin"
    ? "Show in Finder"
    : platform === "win32"
      ? "Show in File Explorer"
      : "Show in Folder"

export const absoluteFilePath = (workingFolder: string, path: string): string =>
  path.startsWith("/") ? path : `${workingFolder.replace(/[\\/]$/, "")}/${path}`

// Empty without a desktop bridge, which has no app to open a file with.
export const fileOpeningItems = (
  platform: string | undefined,
  open: () => void,
  show: () => void,
): ReadonlyArray<CoreMenuItem> =>
  platform === undefined
    ? []
    : [
        { label: "Open with default app", icon: "external-link", onSelect: open },
        { label: showInFolderLabel(platform), icon: "folder-open", onSelect: show },
      ]
