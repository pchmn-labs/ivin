import { useAtomValue } from "@effect/atom-react"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { useCloseViewsOnMove } from "../../view/hooks/use-close-views-on-move.ts"
import { ViewLives } from "../../view/ui/view-lives.tsx"
import { tabsOf } from "../atoms/list-tabs.ts"

function SessionLives({ projectPath, sessionId }: { projectPath: string; sessionId: string }) {
  const workingFolder = useAtomValue(sessionsOf(projectPath).item(sessionId))?.workingFolder
  useCloseViewsOnMove(sessionId, workingFolder)
  return workingFolder === undefined ? null : (
    <ViewLives sessionId={sessionId} workingFolder={workingFolder} />
  )
}

function ProjectSessionLives({ projectPath }: { projectPath: string }) {
  const sessionTabs = useAtomValue(tabsOf(projectPath).sessionTabs)
  return sessionTabs.map(({ sessionId }) => (
    <SessionLives key={sessionId} projectPath={projectPath} sessionId={sessionId} />
  ))
}

// Mounted whatever project or session is shown, so a view's page stays loaded across a switch.
export function OpenSessionLives() {
  const { projects } = useAtomValue(projectsAtom.value)
  return projects.map((project) => (
    <ProjectSessionLives key={project.path} projectPath={project.path} />
  ))
}
