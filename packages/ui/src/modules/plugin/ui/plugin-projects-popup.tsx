import { Popover } from "@base-ui/react/popover"
import type { Project } from "@ivin/contracts/project"
import { useRef, type KeyboardEvent, type ReactElement } from "react"
import { Icon } from "@ivin/kit"
import { ProjectMark } from "../../project/ui/project-mark.tsx"

export interface ProjectRow {
  readonly label?: string
  readonly project?: Pick<Project, "name" | "path" | "icon">
  readonly checked: boolean
  readonly dimmed?: boolean
  readonly disabled?: boolean
  readonly onToggle?: () => void
}

const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
  event.preventDefault()
  const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
  const at = rows.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key === "ArrowDown" ? Math.min(rows.length - 1, at + 1) : Math.max(0, at - 1)
  rows[next]?.focus()
}

function CheckRow({ row }: { row: ProjectRow }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={row.checked}
      className="iv-plugin-projects__option"
      data-dimmed={row.dimmed || undefined}
      disabled={row.disabled}
      onClick={row.onToggle}
    >
      <span
        className="iv-plugin-projects__check"
        data-checked={row.checked || undefined}
        aria-hidden="true"
      >
        {row.checked && <Icon name="check" size={12} />}
      </span>
      {row.project !== undefined && <ProjectMark project={row.project} size={16} />}
      <span className="iv-plugin-projects__name">{row.label ?? row.project?.name}</span>
    </button>
  )
}

export default function PluginProjectsPopup({
  trigger,
  open,
  onOpenChange,
  title,
  head,
  rows,
}: {
  trigger: ReactElement
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  head: ProjectRow | null
  rows: ReadonlyArray<ProjectRow>
}) {
  const body = useRef<HTMLDivElement>(null)
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} collisionPadding={8}>
          <Popover.Popup className="iv-plugin-projects" initialFocus={body} aria-label={title}>
            <div
              ref={body}
              tabIndex={-1}
              className="iv-plugin-projects__body"
              onKeyDown={moveFocus}
            >
              <p className="iv-plugin-projects__title">{title}</p>
              {head !== null && <CheckRow row={head} />}
              <div
                role="group"
                aria-label="Projects"
                className="iv-plugin-projects__list"
                data-under-head={head !== null || undefined}
              >
                {rows.map((row) => (
                  <CheckRow key={row.project?.path ?? row.label} row={row} />
                ))}
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
