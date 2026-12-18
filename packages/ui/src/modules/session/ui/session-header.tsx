import { useAtomValue } from "@effect/atom-react"
import type { Session } from "@ivin/contracts/session"
import { Slot } from "../../../app/slot-renderer.tsx"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { SessionActions } from "../../transcript/ui/session-actions.tsx"
import { useSessionActions } from "../hooks/use-session-actions.ts"
import "./session-header.css"

export function SessionHeader({ session }: { session: Session }) {
  const actions = useSessionActions(session, false)
  const projectName = useAtomValue(projectsAtom.value).projects.find(
    (project) => project.path === session.projectPath,
  )?.name
  return (
    <header className="iv-session-header">
      <h2 className="iv-session-header__title" title={session.title}>
        {projectName !== undefined && (
          <span className="iv-session-header__project">
            {projectName}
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
      <div className="iv-session-header__fill">
        <Slot slot="session.header" props={{ session }} />
      </div>
      <SessionActions sessionId={session.id} placement="header" />
    </header>
  )
}
