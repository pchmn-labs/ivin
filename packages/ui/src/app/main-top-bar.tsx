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
}: {
  projectPath: string | null
  controls: ShellControlsProps | null
  end?: ReactNode
  covered?: boolean
}) {
  return (
    <header className="iv-main-top-bar">
      {controls && <ShellControls {...controls} />}
      {projectPath !== null && (
        <>
          <HistoryButtons projectPath={projectPath} keys={!covered} />
          <TabBar projectPath={projectPath} />
        </>
      )}
      {end !== undefined && <div className="iv-main-top-bar__end">{end}</div>}
    </header>
  )
}
