import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { useLayoutEffect, useRef, type ReactNode } from "react"
import { ContextMenu } from "../../../core/components/menu/menu.tsx"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Tooltip } from "../../../core/components/tooltip/tooltip.tsx"
import { projectsAtom } from "../atoms/list-projects.ts"
import { selectProjectAtom } from "../atoms/select-project.ts"
import { waitingCountsAtom } from "../atoms/waiting-counts.ts"
import { useProjectIconPicker } from "../hooks/use-project-icon-picker.ts"
import { useOpenFolder } from "../hooks/use-open-folder.ts"
import { projectLabel } from "../rules/project-label.ts"
import { LazyProjectIconPicker } from "./lazy-project-icon-picker.tsx"
import { ProjectMark } from "./project-mark.tsx"
import "./project-strip.css"

function StripButton({ project, selected }: { project: Project; selected: boolean }) {
  const selectProject = useAtomSet(selectProjectAtom)
  const waiting = useAtomValue(waitingCountsAtom)[project.path] ?? 0
  const label = projectLabel(project.name, waiting)
  const { anchor, close, rememberTrigger, changeIcon } = useProjectIconPicker()
  return (
    <ContextMenu items={[changeIcon]}>
      <div
        className="iv-project-strip__item"
        onContextMenu={(event) => rememberTrigger(event.currentTarget)}
      >
        <Tooltip side="top" content={label}>
          <button
            type="button"
            className="iv-project-strip__project"
            aria-label={label}
            aria-current={selected}
            onClick={() => selectProject(project.path)}
          >
            <ProjectMark project={project} size={16} />
          </button>
        </Tooltip>
        {waiting > 0 && <span className="iv-project-strip__waiting" aria-hidden="true" />}
        <LazyProjectIconPicker project={project} anchor={anchor} onClose={close} />
      </div>
    </ContextMenu>
  )
}

// `end` stays at the strip's end while the projects scroll.
export function ProjectStrip({ end }: { end?: ReactNode }) {
  const { projects, selectedPath } = useAtomValue(projectsAtom.value)
  const { openFolder } = useOpenFolder()
  const row = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    row.current?.querySelector('[aria-current="true"]')?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    })
  }, [selectedPath])

  return (
    <div className="iv-project-strip">
      <div ref={row} className="iv-project-strip__row" role="group" aria-label="Projects">
        {projects.map((project) => (
          <StripButton
            key={project.path}
            project={project}
            selected={project.path === selectedPath}
          />
        ))}
      </div>
      <IconButton icon="plus" label="Open folder…" size="sm" onClick={openFolder} />
      {end !== undefined && (
        <>
          <span className="iv-project-strip__separator" aria-hidden="true" />
          {end}
        </>
      )}
    </div>
  )
}
