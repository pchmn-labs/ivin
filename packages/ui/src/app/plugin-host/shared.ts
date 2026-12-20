import { useAtomValue } from "@effect/atom-react"
import { Cause, Exit } from "effect"
import { type ActionFailure } from "@ivin/plugin-api/ui"
import { selectedProjectAtom } from "../../modules/project/atoms/selected-project.ts"
import { openSessionOf } from "../../modules/session/atoms/open-sessions.ts"
import { subViewsOf } from "../../modules/tab/atoms/list-sub-views.ts"

export const NO_PROJECT = ""

export const useProjectPath = () => useAtomValue(selectedProjectAtom)?.path ?? NO_PROJECT

export const useSubViewOnScreen = (sessionId: string) => {
  const workingFolder = useWorkingFolderOf(sessionId)
  const { selected, sessionTabSelected } = useAtomValue(subViewsOf(sessionId, workingFolder).value)
  return sessionTabSelected ? null : selected
}

export const useOpenSession = (sessionId: string) => useAtomValue(openSessionOf(sessionId))

export const useWorkingFolderOf = (sessionId: string) =>
  useOpenSession(sessionId)?.workingFolder ?? ""

// The session may belong to another project than the one on screen, from the Working panel.
export const useSessionProjectPath = (sessionId: string) =>
  useOpenSession(sessionId)?.projectPath ?? NO_PROJECT

export const failureOf = <A>(
  exit: Exit.Exit<A, unknown>,
  describe: (error: unknown) => ActionFailure,
): ActionFailure | undefined =>
  Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)
    ? undefined
    : describe(Cause.squash(exit.cause))
