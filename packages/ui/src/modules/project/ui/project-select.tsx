import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { Icon, Menu } from "@ivin/kit"
import { projectsAtom } from "../atoms/list-projects.ts"
import { selectProjectAtom } from "../atoms/select-project.ts"
import { waitingCountsAtom, waitingTonesAtom } from "../atoms/waiting-counts.ts"
import { useOpenFolder } from "../hooks/use-open-folder.ts"
import { useProjectActions } from "../hooks/use-project-actions.ts"
import { projectLabel } from "../rules/project-label.ts"
import { LazyProjectIconPicker } from "./lazy-project-icon-picker.tsx"
import { ProjectMark } from "./project-mark.tsx"
import "./project-select.css"

// With `actions`, the menu also takes the project's actions, for where no Project actions button shows.
export function ProjectSelect({
  project,
  actions = false,
}: {
  project: Project
  actions?: boolean
}) {
  const { projects, selectedPath } = useAtomValue(projectsAtom.value)
  const waiting = useAtomValue(waitingCountsAtom)
  const waitingTones = useAtomValue(waitingTonesAtom)
  const selectProject = useAtomSet(selectProjectAtom)
  const { openFolder } = useOpenFolder()
  const projectActions = useProjectActions(project)

  return (
    <>
      <Menu
        onOpenChange={(open) => open && projectActions.rememberTrigger(document.activeElement)}
        trigger={
          <button
            type="button"
            className="iv-project-select"
            aria-label={`${project.name}, switch project`}
          >
            <ProjectMark project={project} size={16} />
            <span
              className="iv-project-select__name"
              data-testid="project-name"
              title={project.path}
            >
              {project.name}
            </span>
            <Icon name="chevron-down" size={14} />
          </button>
        }
        items={[
          ...projects.map((each) => {
            const count = waiting[each.path] ?? 0
            return {
              label: each.name,
              "aria-label": projectLabel(each.name, count),
              leading: <ProjectMark project={each} size={16} />,
              ...(count > 0 && {
                trailing: (
                  <span className="iv-project-select__waiting" data-tone={waitingTones[each.path]}>
                    {count}
                  </span>
                ),
              }),
              checked: each.path === selectedPath,
              onSelect: () => selectProject(each.path),
            }
          }),
          "separator" as const,
          { label: "Open folder…", onSelect: openFolder },
          ...(actions ? projectActions.items : []),
        ]}
      />
      {actions && (
        <LazyProjectIconPicker
          project={project}
          anchor={projectActions.anchor}
          onClose={projectActions.close}
        />
      )}
    </>
  )
}
