import { useAtom } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import type { ReactNode } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { archivedViewOpenAtom } from "../../session/atoms/archived-view.ts"
import { ArchivedSessionList } from "../../session/ui/archived-session-list.tsx"
import { useProjectActions } from "../hooks/use-project-actions.ts"
import { LazyProjectIconPicker } from "./lazy-project-icon-picker.tsx"
import { ProjectSelect } from "./project-select.tsx"
import "./project-column.css"

export interface ProjectHead {
  readonly start: ReactNode
  readonly end: ReactNode
}

// The head's parts go to `children`, which lays them out around the sidebar's tabs.
export function ProjectColumn({
  project,
  children,
}: {
  project: Project
  children: (head: ProjectHead) => ReactNode
}) {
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
      {children({
        start: <ProjectSelect project={project} />,
        end: <ProjectActions project={project} />,
      })}
    </div>
  )
}

function ProjectActions({ project }: { project: Project }) {
  const { anchor, close, rememberTrigger, items } = useProjectActions(project)
  return (
    <>
      <Menu
        align="end"
        onOpenChange={(open) => open && rememberTrigger(document.activeElement)}
        trigger={<IconButton icon="ellipsis" label="Project actions" size="sm" />}
        items={items}
      />
      <LazyProjectIconPicker project={project} anchor={anchor} onClose={close} />
    </>
  )
}
