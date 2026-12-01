import { useAtom } from "@effect/atom-react"
import type { ReactNode } from "react"
import type { Project } from "@ivin/contracts/project"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { useCommandKey } from "../../keybinding/hooks/use-key-hint.ts"
import { archivedViewOpenAtom } from "../../session/atoms/archived-view.ts"
import { ArchivedSessionList } from "../../session/ui/archived-session-list.tsx"
import { NewSessionButton } from "../../session/ui/new-session-button.tsx"
import { useProjectIconPicker } from "../hooks/use-project-icon-picker.ts"
import { useRequestCloseProject } from "../hooks/use-request-close-project.ts"
import { LazyProjectIconPicker } from "./lazy-project-icon-picker.tsx"
import { ProjectMark } from "./project-mark.tsx"
import { ProjectSelect } from "./project-select.tsx"
import "./project-column.css"

export function ProjectColumn({
  project,
  projectMenu = false,
  children,
}: {
  project: Project
  projectMenu?: boolean
  children: ReactNode
}) {
  const requestClose = useRequestCloseProject()
  const { anchor, close, rememberTrigger, changeIcon } = useProjectIconPicker()
  const [archivedOpen, setArchivedOpen] = useAtom(archivedViewOpenAtom)
  const archivedKey = useCommandKey("session.showArchived")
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
      <div className="iv-project-column__head" data-project-menu={projectMenu || undefined}>
        {projectMenu ? (
          <ProjectSelect project={project} />
        ) : (
          <>
            <ProjectMark project={project} size={16} />
            <h1 className="iv-project-column__name" data-testid="project-name" title={project.path}>
              {project.name}
            </h1>
          </>
        )}
        <NewSessionButton projectPath={project.path} icon="new-session" size="md" />
        <Menu
          align="end"
          onOpenChange={(open) => open && rememberTrigger(document.activeElement)}
          trigger={<IconButton icon="ellipsis" label="Project actions" size="sm" />}
          items={[
            {
              label: "Archived sessions",
              icon: "archive",
              ...(archivedKey !== null && { hint: archivedKey }),
              onSelect: () => setArchivedOpen(true),
            },
            changeIcon,
            "separator",
            {
              label: "Close project",
              icon: "x",
              onSelect: () => requestClose(project),
            },
          ]}
        />
      </div>
      <LazyProjectIconPicker project={project} anchor={anchor} onClose={close} />
      {children}
    </div>
  )
}
