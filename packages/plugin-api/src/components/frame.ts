import type { ReactNode } from "react"
import type { Tab as OpenTab, TabGroup as OpenTabGroup } from "../types.ts"
import { hostComponent } from "./define-component.ts"
import type { ReorderItem } from "./layout.ts"
import type { IconName } from "./marks.ts"

// A row of tabs over one panel, the shown tab's: `children`.
export interface TabsProps {
  readonly tabs: ReadonlyArray<{
    readonly value: string
    readonly label: string
    readonly icon?: IconName
    // After the label, or on an icon tab's corner, such as a count.
    readonly badge?: ReactNode
    // The command the tab shows, whose key its tooltip gives.
    readonly command?: string
  }>
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly "aria-label": string
  // Icon tabs show only their icon, and their label in a tooltip and as their name.
  readonly variant?: "text" | "icon"
  // In the tabs' row, before and after the tabs.
  readonly start?: ReactNode
  readonly end?: ReactNode
  readonly className?: string
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

// The row of the tab bar's tabs: the arrow keys move between them.
export interface TabListProps {
  readonly "aria-label": string
  readonly className?: string
  readonly children: ReactNode
}

// A tab of the selected project, drawn as the tab bar draws it, with its menu, its card and its close button.
export interface TabProps {
  readonly tab: OpenTab
  readonly reorder?: ReorderItem
}

// Where `useTabsReorder` attaches to a group: its whole frame moves when its name is dragged.
export interface TabGroupReorder {
  readonly frame: ReorderItem
  readonly name: ReorderItem
}

// A tab group of the selected project around its tabs, `children`: its name, which folds it, its colour and its menu.
export interface TabGroupProps {
  readonly group: OpenTabGroup
  // `bar`: in a `TabList`, where a folded group's `Tab`s show only their icon.
  // `list`: an `li` whose tabs are `li`s too, left out while the group is folded.
  readonly look: "bar" | "list"
  readonly reorder?: TabGroupReorder
  readonly children?: ReactNode
}

// The selected project's name, which opens the list of open projects. `actions` adds the project's actions to it.
export interface ProjectSelectProps {
  readonly actions?: boolean
}

// The open projects as a row of icons; `end` stays at its end while the projects scroll.
export interface ProjectStripProps {
  readonly end?: ReactNode
}

// The open projects as a column of icons; `end` sits at its foot.
export interface ProjectRailProps {
  readonly end?: ReactNode
}

// The picker of a project's icon, open beside `anchor` until `onClose`; nothing while `anchor` is null.
export interface ProjectIconPickerProps {
  readonly projectPath: string
  readonly anchor: HTMLElement | null
  readonly side?: "bottom" | "right"
  readonly onClose: () => void
}

// ivin's update and the agents'. `compact` keeps icons; otherwise a downloaded update of ivin alone reads "Update".
export interface UpdateButtonProps {
  readonly compact?: boolean
}

// A resizable pair of panes; the size the user drags to is kept under `name`.
export interface SplitProps {
  // `row`: side by side, the first pane resized; `column`: stacked, the second pane resized.
  readonly direction: "row" | "column"
  readonly label: string
  readonly name: string
  readonly defaultSize: number
  readonly min: number
  readonly max: number
  readonly first: ReactNode
  readonly second: ReactNode
}

// Resizes its parent, which the handle sits on an edge of, through a CSS custom property of the parent.
export interface ResizeHandleProps {
  readonly label: string
  readonly edge: "right" | "left" | "top"
  readonly property: string
  readonly name: string
  readonly min: number
  readonly max: (element: HTMLElement) => number
}

// A button that shows and hides `children`.
export interface CollapsibleProps {
  readonly trigger: ReactNode
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly children?: ReactNode
}

export type NoProps = Record<string, never>

export const Tabs = hostComponent((c) => c.Tabs)
export const TabList = hostComponent((c) => c.TabList)
export const Tab = hostComponent((c) => c.Tab)
export const TabGroup = hostComponent((c) => c.TabGroup)
export const ProjectSelect = hostComponent((c) => c.ProjectSelect)
export const ProjectStrip = hostComponent((c) => c.ProjectStrip)
export const ProjectRail = hostComponent((c) => c.ProjectRail)
export const ProjectIconPicker = hostComponent((c) => c.ProjectIconPicker)
export const ProjectActionsMenu = hostComponent((c) => c.ProjectActionsMenu)
export const ArchivedSessions = hostComponent((c) => c.ArchivedSessions)
export const UpdateButton = hostComponent((c) => c.UpdateButton)
export const SettingsButton = hostComponent((c) => c.SettingsButton)
export const HistoryButtons = hostComponent((c) => c.HistoryButtons)
export const Split = hostComponent((c) => c.Split)
export const ResizeHandle = hostComponent((c) => c.ResizeHandle)
export const Collapsible = hostComponent((c) => c.Collapsible)
