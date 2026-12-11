import type { CoreMenuItem } from "../../../core/components/menu/menu.tsx"
import { absoluteFilePath } from "./show-in-folder.ts"

export const copyPathItems = (
  folder: string,
  path: string,
  copy: (text: string) => void,
): ReadonlyArray<CoreMenuItem> => {
  const absolutePath = absoluteFilePath(folder, path)
  return [
    { label: "Copy Path", icon: "copy", onSelect: () => copy(absolutePath) },
    // A file opened from outside the folder carries its absolute path, so it has no relative one.
    ...(absolutePath === path
      ? []
      : [{ label: "Copy Relative Path", icon: "copy" as const, onSelect: () => copy(path) }]),
  ]
}
