import type { ReactNode } from "react"
import { TabBar } from "../modules/tab/ui/tab-bar.tsx"
import { HistoryButtons } from "./history-buttons.tsx"
import { ShellControls, type ShellControlsProps } from "./shell-controls.tsx"
import "./main-top-bar.css"

export function MainTopBar({
  projectPath,
  controls,
  end,
  covered = false,
  history = false,
}: {
  projectPath: string | null
  controls: ShellControlsProps | null
  end?: ReactNode
  covered?: boolean
  // Back and Forward lead the tabs, when the sidebar's row does not hold them.
  history?: boolean
}) {
  return (
    <header className="iv-main-top-bar">
      {controls && <ShellControls {...controls} covered={covered} />}
      {history && projectPath !== null && (
        <HistoryButtons projectPath={projectPath} keys={!covered} />
      )}
      {projectPath !== null && <TabBar projectPath={projectPath} />}
      {end !== undefined && <div className="iv-main-top-bar__end">{end}</div>}
    </header>
  )
}
