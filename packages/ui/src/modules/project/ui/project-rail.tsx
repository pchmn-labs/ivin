import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { ReactNode } from "react"
import type { Project } from "@ivin/contracts/project"
import { ContextMenu, IconButton, Tooltip } from "@ivin/kit"
import { projectsAtom } from "../atoms/list-projects.ts"
import { selectProjectAtom } from "../atoms/select-project.ts"
import { waitingCountsAtom, waitingTonesAtom } from "../atoms/waiting-counts.ts"
import { useProjectIconPicker } from "../hooks/use-project-icon-picker.ts"
import { useOpenFolder } from "../hooks/use-open-folder.ts"
import { projectLabel } from "../rules/project-label.ts"
import { LazyProjectIconPicker } from "./lazy-project-icon-picker.tsx"
import { ProjectMark } from "./project-mark.tsx"
import "./project-rail.css"

function ProjectButton({ project, selected }: { project: Project; selected: boolean }) {
  const selectProject = useAtomSet(selectProjectAtom)
  const waiting = useAtomValue(waitingCountsAtom)[project.path] ?? 0
  const waitingTone = useAtomValue(waitingTonesAtom)[project.path]
  const label = projectLabel(project.name, waiting)
  const { anchor, close, rememberTrigger, changeIcon } = useProjectIconPicker()

  return (
    <ContextMenu items={[changeIcon]}>
      <div
        className="iv-project-rail__item"
        onContextMenu={(event) => rememberTrigger(event.currentTarget)}
      >
        <Tooltip side="right" content={label}>
          <button
            type="button"
            className="iv-project-rail__project"
            aria-label={label}
            aria-current={selected}
            onClick={() => selectProject(project.path)}
          >
            <ProjectMark project={project} size={20} />
          </button>
        </Tooltip>
        {waiting > 0 && (
          <span
            className="iv-project-rail__badge"
            data-tone={waitingTone}
            aria-hidden="true"
            data-testid="project-waiting"
          >
            {waiting}
          </span>
        )}
        <LazyProjectIconPicker project={project} anchor={anchor} side="right" onClose={close} />
      </div>
    </ContextMenu>
  )
}

// `end` sits at the rail's foot, under the projects.
export function ProjectRail({ end }: { end?: ReactNode }) {
  const { projects, selectedPath } = useAtomValue(projectsAtom.value)
  const { openFolder } = useOpenFolder()

  return (
    <nav className="iv-project-rail" aria-label="Projects">
      {projects.map((project) => (
        <ProjectButton
          key={project.path}
          project={project}
          selected={project.path === selectedPath}
        />
      ))}
      <IconButton icon="plus" label="Open folder…" size="sm" onClick={openFolder} />
      {end !== undefined && <div className="iv-project-rail__end">{end}</div>}
    </nav>
  )
}
