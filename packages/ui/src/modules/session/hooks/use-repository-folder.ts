import { useAtomValue } from "@effect/atom-react"
import type { Session } from "@ivin/contracts/session"
import { useWorkspaceFolders } from "../../project/hooks/use-is-workspace.ts"
import { workingFolderChoiceOf } from "../atoms/working-folder-choice.ts"
import { workspaceRepositoryFolder } from "../rules/workspace-location.ts"

export const useRepositoryFolder = (sessionId: string, session: Session | undefined) => {
  const choice = useAtomValue(workingFolderChoiceOf(sessionId))
  const folders = useWorkspaceFolders(session?.projectPath ?? "")
  if (session === undefined) return null
  return folders === null
    ? session.workingFolder
    : workspaceRepositoryFolder(session, choice, folders)
}
