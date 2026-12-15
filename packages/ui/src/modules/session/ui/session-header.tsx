import { useAtomValue } from "@effect/atom-react"
import type { Session } from "@ivin/contracts/session"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { ProjectMark } from "../../project/ui/project-mark.tsx"
import { SessionActions } from "../../transcript/ui/session-actions.tsx"
import { useSessionActions } from "../hooks/use-session-actions.ts"
import "./session-header.css"

export function SessionHeader({ session }: { session: Session }) {
  const actions = useSessionActions(session, false)
  const project = useAtomValue(projectsAtom.value).projects.find(
    (project) => project.path === session.projectPath,
  )
  return (
    <header className="iv-session-header">
      {project !== undefined && (
        <span className="iv-session-header__mark">
          <ProjectMark project={project} size={16} />
        </span>
      )}
      <h2 className="iv-session-header__title" title={session.title}>
        {project !== undefined && (
          <span className="iv-session-header__project">
            {project.name}
            <span className="iv-session-header__slash" aria-hidden>
              /
            </span>
          </span>
        )}
        {session.title}
      </h2>
      <Menu
        trigger={<IconButton icon="ellipsis" label="Session menu" size="sm" tooltipSide="bottom" />}
        items={actions.items}
      />
      <span className="iv-session-header__fill" />
      <SessionActions sessionId={session.id} placement="header" />
    </header>
  )
}
