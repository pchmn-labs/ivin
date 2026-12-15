import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { useContext } from "react"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useCommandKey } from "../../keybinding/hooks/use-key-hint.ts"
import { projectsAtom } from "../atoms/list-projects.ts"
import { selectProjectAtom } from "../atoms/select-project.ts"
import { waitingCountsAtom } from "../atoms/waiting-counts.ts"
import { useOpenFolder } from "../hooks/use-open-folder.ts"
import { useProjectIconPicker } from "../hooks/use-project-icon-picker.ts"
import { useRequestCloseProject } from "../hooks/use-request-close-project.ts"
import { projectLabel } from "../rules/project-label.ts"
import { LazyProjectIconPicker } from "./lazy-project-icon-picker.tsx"
import { ProjectMark } from "./project-mark.tsx"
import "./project-select.css"

export function ProjectSelect({ project }: { project: Project }) {
  const registry = useContext(RegistryContext)
  const { projects, selectedPath } = useAtomValue(projectsAtom.value)
  const waiting = useAtomValue(waitingCountsAtom)
  const selectProject = useAtomSet(selectProjectAtom)
  const { openFolder } = useOpenFolder()
  const requestClose = useRequestCloseProject()
  const { anchor, close, rememberTrigger, changeIcon } = useProjectIconPicker()
  const archivedKey = useCommandKey("session.showArchived")

  return (
    <>
      <Menu
        onOpenChange={(open) => open && rememberTrigger(document.activeElement)}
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
                trailing: <span className="iv-project-select__waiting">{count}</span>,
              }),
              checked: each.path === selectedPath,
              onSelect: () => selectProject(each.path),
            }
          }),
          "separator" as const,
          { label: "Open folder…", icon: "plus" as const, onSelect: openFolder },
          {
            label: "Archived sessions",
            icon: "archive" as const,
            ...(archivedKey !== null && { hint: archivedKey }),
            // The command also opens a closed sidebar, where the list shows.
            onSelect: () => runCommand(registry, "session.showArchived"),
          },
          changeIcon,
          "separator" as const,
          {
            label: `Close ${project.name}`,
            icon: "x" as const,
            onSelect: () => requestClose(project),
          },
        ]}
      />
      <LazyProjectIconPicker project={project} anchor={anchor} onClose={close} />
    </>
  )
}
