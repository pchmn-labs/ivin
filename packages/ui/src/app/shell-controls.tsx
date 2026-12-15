import { RegistryContext } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { useContext } from "react"
import { IconButton } from "../core/components/button/button.tsx"
import { runCommand } from "../modules/command/atoms/run-command.ts"
import { useKeyHint } from "../modules/keybinding/hooks/use-key-hint.ts"
import { ProjectSelect } from "../modules/project/ui/project-select.tsx"
import { isDevBuild } from "../shared/adapters/dev-build.ts"
import { HistoryButtons } from "./history-buttons.tsx"
import "./shell-controls.css"

export interface ShellControlsProps {
  readonly project: Project
  readonly sidebarOpen: boolean
  readonly onToggleSidebar: () => void
  readonly covered?: boolean
  // False where Back and Forward lead the tab bar instead.
  readonly history?: boolean
}

// With the sidebar hidden, the row also takes what the sidebar's project row holds.
export function ShellControls({
  project,
  sidebarOpen,
  onToggleSidebar,
  covered = false,
  history = true,
}: ShellControlsProps) {
  const registry = useContext(RegistryContext)
  const toggleHint = useKeyHint("Toggle sidebar", "sidebar.toggle")
  const goToHint = useKeyHint("Go to session", "session.goTo")
  return (
    <div className="iv-shell-controls" data-sidebar={sidebarOpen ? "open" : "closed"}>
      <span className="iv-shell-controls__lights" aria-hidden="true" />
      <IconButton
        icon="panel-left"
        label="Toggle sidebar"
        tooltip={toggleHint}
        size="sm"
        aria-expanded={sidebarOpen}
        onClick={onToggleSidebar}
      />
      {isDevBuild() && (
        <span className="iv-shell-controls__dev" data-testid="dev-build">
          Dev build
        </span>
      )}
      {history && <HistoryButtons projectPath={project.path} keys={!covered} />}
      {!sidebarOpen && (
        <>
          <IconButton
            icon="search"
            label="Go to session"
            tooltip={goToHint}
            size="sm"
            onClick={() => runCommand(registry, "session.goTo")}
          />
          <ProjectSelect project={project} actions />
        </>
      )}
    </div>
  )
}
