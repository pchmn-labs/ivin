import { useAtomValue } from "@effect/atom-react"
import type { Session } from "@ivin/contracts/session"
import { useMemo } from "react"
import { useWorkspaceFolders } from "../../project/hooks/use-is-workspace.ts"
import { workingFolderChoiceOf } from "../atoms/working-folder-choice.ts"
import { workspaceRepositoryFolders } from "../rules/workspace-location.ts"

export const useRepositoryFolders = (sessionId: string, session: Session | undefined) => {
  const choice = useAtomValue(workingFolderChoiceOf(sessionId))
  const folders = useWorkspaceFolders(session?.projectPath ?? "")
  const found =
    session === undefined
      ? []
      : folders === null
        ? [session.workingFolder]
        : workspaceRepositoryFolders(session, choice, folders)
  const key = found.join("\0")
  // A completion source's effects depend on it, so it keeps its identity while its folders do.
  return useMemo(() => found, [key])
}
