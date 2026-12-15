import { useAtom } from "@effect/atom-react"
import type { ReactNode } from "react"
import type { Project } from "@ivin/contracts/project"
import { archivedViewOpenAtom } from "../../session/atoms/archived-view.ts"
import { ArchivedSessionList } from "../../session/ui/archived-session-list.tsx"
import "./project-column.css"

export function ProjectColumn({ project, children }: { project: Project; children: ReactNode }) {
  const [archivedOpen, setArchivedOpen] = useAtom(archivedViewOpenAtom)
  return (
    <div className="iv-project-column">
      {archivedOpen ? (
        <ArchivedSessionList
          projectPath={project.path}
          projectName={project.name}
          onBack={() => setArchivedOpen(false)}
        />
      ) : (
        children
      )}
    </div>
  )
}
