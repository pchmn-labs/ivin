import type { WindowViewLayoutProps } from "@ivin/plugin-api/ui"
import { useContext } from "react"
import { ResizeHandle } from "../../../core/components/resize-handle/resize-handle.tsx"
import { WindowViewContext } from "./window-view.tsx"

const SIDEBAR_MIN = 200
const SIDEBAR_MAX_SHARE = 0.5

export function WindowViewLayout({
  sidebar,
  children,
  sidebarLabel = "Sidebar",
}: WindowViewLayoutProps) {
  const view = useContext(WindowViewContext)
  return (
    <div className="iv-window-view-layout">
      <aside className="iv-window-view-layout__sidebar" aria-label={sidebarLabel}>
        <div className="iv-window-view-layout__sidebar-body">{sidebar}</div>
        <ResizeHandle
          label={`Resize the ${sidebarLabel.toLowerCase()}`}
          edge="right"
          property="--iv-window-view-sidebar-width"
          name={`window-view-sidebar:${view ?? ""}`}
          min={SIDEBAR_MIN}
          max={(element) => (element.parentElement?.clientWidth ?? 0) * SIDEBAR_MAX_SHARE}
        />
      </aside>
      <div className="iv-window-view-layout__main">{children}</div>
    </div>
  )
}
