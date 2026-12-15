import { RegistryContext, useAtom } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { useContext, type ReactNode } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useKeyHint } from "../../keybinding/hooks/use-key-hint.ts"
import { archivedViewOpenAtom } from "../../session/atoms/archived-view.ts"
import { ArchivedSessionList } from "../../session/ui/archived-session-list.tsx"
import { NewSessionButton } from "../../session/ui/new-session-button.tsx"
import { useProjectActions } from "../hooks/use-project-actions.ts"
import { LazyProjectIconPicker } from "./lazy-project-icon-picker.tsx"
import { ProjectSelect } from "./project-select.tsx"
import "./project-column.css"

export function ProjectColumn({ project, children }: { project: Project; children: ReactNode }) {
  const [archivedOpen, setArchivedOpen] = useAtom(archivedViewOpenAtom)
  if (archivedOpen) {
    return (
      <div className="iv-project-column">
        <ArchivedSessionList
          projectPath={project.path}
          projectName={project.name}
          onBack={() => setArchivedOpen(false)}
        />
      </div>
    )
  }
  return (
    <div className="iv-project-column">
      <ProjectHead project={project} />
      {children}
    </div>
  )
}

function ProjectHead({ project }: { project: Project }) {
  const registry = useContext(RegistryContext)
  const goToHint = useKeyHint("Go to session", "session.goTo")
  const { anchor, close, rememberTrigger, items } = useProjectActions(project)
  return (
    <div className="iv-project-column__head" data-testid="project-head">
      <ProjectSelect project={project} />
      <IconButton
        icon="search"
        label="Go to session"
        tooltip={goToHint}
        size="sm"
        onClick={() => runCommand(registry, "session.goTo")}
      />
      <NewSessionButton projectPath={project.path} icon="new-session" size="sm" />
      <Menu
        align="end"
        onOpenChange={(open) => open && rememberTrigger(document.activeElement)}
        trigger={<IconButton icon="ellipsis" label="Project actions" size="sm" />}
        items={items}
      />
      <LazyProjectIconPicker project={project} anchor={anchor} onClose={close} />
    </div>
  )
}
