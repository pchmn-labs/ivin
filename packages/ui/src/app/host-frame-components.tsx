import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { Suspense, lazy } from "react"
import type {
  ProjectIconPickerProps,
  ProjectSelectProps,
  TabsProps,
  UpdateButtonProps,
} from "@ivin/plugin-api/ui"
import { IconButton, Menu } from "@ivin/kit"
import { Tabs } from "../core/components/tabs/tabs.tsx"
import { useAppCovered } from "../core/window/app-covered.ts"
import { useCommandKeys } from "../modules/keybinding/hooks/use-key-hint.ts"
import { projectsAtom } from "../modules/project/atoms/list-projects.ts"
import { selectedProjectAtom } from "../modules/project/atoms/selected-project.ts"
import { useProjectActions } from "../modules/project/hooks/use-project-actions.ts"
import { LazyProjectIconPicker } from "../modules/project/ui/lazy-project-icon-picker.tsx"
import { ProjectSelect } from "../modules/project/ui/project-select.tsx"
import { archivedViewOpenAtom } from "../modules/session/atoms/archived-view.ts"
import { ArchivedSessionList } from "../modules/session/ui/archived-session-list.tsx"
import { useWindowLayout } from "../modules/setting/hooks/use-window-layout.ts"
import { HistoryButtons, useHistoryKeys } from "./history-buttons.tsx"
import { sidebarOpenAtom } from "./sidebar.ts"

const LazyUpdateButton = lazy(() =>
  import("../modules/update/ui/update-button.tsx").then((m) => ({ default: m.UpdateButton })),
)

export function HostTabs({ tabs, ...props }: TabsProps) {
  const keyOf = useCommandKeys()
  return (
    <Tabs
      {...props}
      tabs={tabs.map(({ command, ...tab }) => {
        const key = keyOf(command)?.label
        return key === undefined ? tab : { ...tab, tooltip: `${tab.label} (${key})` }
      })}
    />
  )
}

export function HostProjectSelect({ actions = false }: ProjectSelectProps) {
  const project = useAtomValue(selectedProjectAtom)
  if (project === null) return null
  return <ProjectSelect project={project} actions={actions} />
}

export function HostProjectIconPicker({ projectPath, ...props }: ProjectIconPickerProps) {
  const { projects } = useAtomValue(projectsAtom.value)
  const project = projects.find((each) => each.path === projectPath)
  if (project === undefined) return null
  return <LazyProjectIconPicker project={project} {...props} />
}

export function HostProjectActionsMenu() {
  const project = useAtomValue(selectedProjectAtom)
  if (project === null) return null
  return <ProjectActions key={project.path} project={project} />
}

function ProjectActions({ project }: { project: Project }) {
  const { anchor, close, rememberTrigger, items } = useProjectActions(project)
  return (
    <>
      <Menu
        align="end"
        onOpenChange={(open) => open && rememberTrigger(document.activeElement)}
        trigger={<IconButton icon="ellipsis" label="Project actions" size="sm" />}
        items={items}
      />
      <LazyProjectIconPicker project={project} anchor={anchor} onClose={close} />
    </>
  )
}

export function HostArchivedSessions() {
  const project = useAtomValue(selectedProjectAtom)
  const setOpen = useAtomSet(archivedViewOpenAtom)
  if (project === null) return null
  return (
    <ArchivedSessionList
      projectPath={project.path}
      projectName={project.name}
      onBack={() => setOpen(false)}
    />
  )
}

export function HostUpdateButton({ compact = false }: UpdateButtonProps) {
  return (
    <Suspense fallback={null}>
      <LazyUpdateButton compact={compact} />
    </Suspense>
  )
}

// The tab bar holds Back and Forward only beside an open sidebar in Floating cards; elsewhere the window's controls do.
const useHistoryInTabBar = () => {
  const sidebarOpen = useAtomValue(sidebarOpenAtom)
  return useWindowLayout() === "panels" && sidebarOpen
}

// The keys stay with the frame, so they work whatever the tab bar's plugin draws.
export function TabBarHistoryKeys({ projectPath }: { projectPath: string }) {
  const covered = useAppCovered()
  useHistoryKeys(projectPath, useHistoryInTabBar() && !covered)
  return null
}

export function HostHistoryButtons() {
  const project = useAtomValue(selectedProjectAtom)
  const inTabBar = useHistoryInTabBar()
  if (project === null || !inTabBar) return null
  return <HistoryButtons projectPath={project.path} keys={false} />
}
