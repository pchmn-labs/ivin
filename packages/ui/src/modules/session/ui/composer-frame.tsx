import type { ComposerFrameProps } from "@ivin/plugin-api/ui"
import { useContext } from "react"
import { ExternalPluginSheets } from "../../plugin/ui/external-plugin-sheets.tsx"
import { ProjectPluginSheets } from "../../plugin/ui/project-plugin-sheets.tsx"
import { BackgroundTasksSheet } from "../../transcript/ui/background-tasks-sheet.tsx"
import { ComposerSession } from "./composer-session.ts"
import "./composer-frame.css"

export function ComposerFrame({
  area,
  alert,
  sheets,
  location,
  status,
  announce,
  children,
}: ComposerFrameProps) {
  const sessionId = useContext(ComposerSession)
  return (
    <div className="iv-composer" data-keybinding-area={area}>
      {alert === undefined || alert === null || alert === false ? null : (
        <div className="iv-composer__alert" data-testid="composer-alert">
          {alert}
        </div>
      )}
      <div className="iv-composer__sheets">
        <ExternalPluginSheets />
        <ProjectPluginSheets />
        {sheets}
        {sessionId !== undefined && <BackgroundTasksSheet sessionId={sessionId} />}
      </div>
      {children}
      {announce === undefined ? null : (
        <span className="iv-visually-hidden" role="status" data-testid="composer-session-status">
          {announce}
        </span>
      )}
      <div className="iv-composer__statusline">
        {location}
        <div className="iv-composer__status-slot" data-testid="composer-status">
          {status}
        </div>
      </div>
    </div>
  )
}
