import { useRef } from "react"
import {
  ArchivedSessions,
  ProjectActionsMenu,
  ProjectRail,
  ProjectSelect,
  ProjectStrip,
  ResizeHandle,
  SettingsButton,
  Slot,
  Tabs,
  UpdateButton,
  useArchivedSessionsShown,
  useContributions,
  useSettings,
  useSidebarPanel,
} from "@ivin/plugin-api/ui"
import { usePanelFocus } from "../hooks/use-panel-focus.ts"

const BOTTOM_MIN = 96
const BOTTOM_MAX_SHARE = 0.7

export function Panels() {
  const panels = useContributions("sidebar.panel")
  const { shown, show } = useSidebarPanel()
  const content = useRef<HTMLDivElement>(null)
  usePanelFocus(content)
  return (
    <Tabs
      aria-label="Sidebar"
      variant="icon"
      data-testid="project-head"
      start={<ProjectSelect />}
      end={<ProjectActionsMenu />}
      tabs={panels.map((panel) => ({
        value: panel.id,
        label: panel.title ?? panel.pluginId,
        ...(panel.icon !== undefined && { icon: panel.icon }),
        ...(panel.badge !== undefined && { badge: panel.badge }),
        ...(panel.command !== undefined && { command: panel.command }),
      }))}
      value={shown ?? ""}
      onValueChange={show}
    >
      <div ref={content} className="panel">
        {shown !== null && <Slot slot="sidebar.panel" props={{}} only={shown} />}
        <Slot slot="default-sidebar.panel-end" props={{}} />
      </div>
    </Tabs>
  )
}

export function SidebarBody() {
  const { layout } = useSettings().sidebar
  const archived = useArchivedSessionsShown()
  return (
    <>
      <div className="body" data-layout={layout}>
        {layout === "rail" && (
          <ProjectRail
            end={
              <>
                <UpdateButton compact />
                <SettingsButton />
              </>
            }
          />
        )}
        <div className="column">{archived ? <ArchivedSessions /> : <Panels />}</div>
      </div>
      <div className="bottom">
        <ResizeHandle
          label="Resize the bottom panel"
          edge="top"
          property="--iv-sidebar-bottom-height"
          name="sidebar-bottom"
          min={BOTTOM_MIN}
          // The sidebar's card: the wrapper elements around this panel have no box.
          max={(element) =>
            ((element.offsetParent as HTMLElement | null)?.clientHeight ?? 0) * BOTTOM_MAX_SHARE
          }
        />
        <div className="bottom-scroll">
          <Slot slot="sidebar.bottom" props={{}} />
        </div>
      </div>
      {layout === "strip" && (
        <ProjectStrip
          end={
            <>
              <UpdateButton />
              <SettingsButton />
            </>
          }
        />
      )}
    </>
  )
}
