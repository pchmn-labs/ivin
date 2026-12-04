import {
  Button,
  Icon,
  Menu,
  Stack,
  Text,
  useBrowsableFolders,
  type MenuItem,
  type Session,
} from "@ivin/plugin-api/ui"
import { useFolderLabel } from "../hooks/use-folder-label.ts"

// The folder the tree shows, and a menu to show another checkout or worktree of the project.
export function FolderRow({
  session,
  folder,
  onShow,
}: {
  session: Session
  folder: string | undefined
  onShow: (folder: string) => void
}) {
  const labelOf = useFolderLabel(session)
  const { folders, failure, retry } = useBrowsableFolders(session.id)
  const shown = folder ?? session.workingFolder
  const branchOf = (path: string) => folders?.find((found) => found.path === path)?.branch ?? null
  const itemOf = (path: string, branch: string | null): MenuItem => ({
    label: labelOf(path),
    icon: path === session.projectPath ? "folder" : "worktree",
    checked: path === shown,
    ...(branch !== null && { hint: branch }),
    onSelect: () => onShow(path),
  })
  const others = (folders ?? []).filter((found) => found.path !== session.workingFolder)
  const items: ReadonlyArray<MenuItem> = [
    { heading: "This session's folder" },
    itemOf(session.workingFolder, branchOf(session.workingFolder) ?? session.branch),
    ...(failure !== null
      ? ["separator" as const, { label: failure.text, disabled: true, onSelect: () => undefined }]
      : []),
    ...(failure?.retryable === true ? [{ label: "Retry", onSelect: retry }] : []),
    ...(folders === null && failure === null
      ? [{ label: "Listing the project's folders…", disabled: true, onSelect: () => undefined }]
      : []),
    ...(others.length > 0
      ? [
          "separator" as const,
          { heading: "Other folders of the project" },
          ...others.map((found) => itemOf(found.path, found.branch)),
        ]
      : []),
  ]
  return (
    <Stack direction="row" align="center" grow>
      <Menu
        trigger={
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Folder shown: ${shown}. Show another folder of the project`}
          >
            <Stack direction="row" gap={1} align="center">
              <Icon name={shown === session.projectPath ? "folder" : "worktree"} size={12} />
              <Text size="xs" tone={folder === undefined ? "faint" : "accent"} mono truncate>
                {labelOf(shown)}
              </Text>
              <Icon name="chevron-down" size={12} />
            </Stack>
          </Button>
        }
        items={items}
      />
    </Stack>
  )
}
