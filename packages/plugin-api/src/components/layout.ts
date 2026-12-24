import type { MouseEvent, PointerEvent, ReactNode } from "react"
import { hostComponent } from "./define-component.ts"
import type { Diagram, Tab, TabGroup } from "../types.ts"
import type { MenuItem } from "./controls.ts"
import type { UsageReport } from "../usage-report.ts"
import type { TabGroupReorder } from "./frame.ts"

export interface TextProps {
  readonly as?: "p" | "span" | "div" | "strong" | "label"
  readonly size?: "xs" | "sm" | "md" | "lg"
  readonly tone?: "default" | "muted" | "faint" | "danger" | "attention" | "accent"
  readonly weight?: "regular" | "medium" | "semibold"
  readonly mono?: boolean
  // Mono on the subtle ground in a hairline frame, as a command reads.
  readonly code?: boolean
  readonly italic?: boolean
  readonly preWrap?: boolean
  readonly truncate?: boolean
  readonly lines?: 1 | 2 | 3
  // Set while the call or work the text names is running.
  readonly shimmer?: boolean
  // Read by screen readers only, for what the screen already shows another way, such as by an icon.
  readonly visuallyHidden?: boolean
  readonly title?: string
  readonly role?: string
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

export type ReorderPlacement = "before" | "after"

export interface DragReorderOptions {
  readonly axis: "x" | "y"
  // In the list's order.
  readonly keys: ReadonlyArray<string>
  readonly onMove: (key: string, target: string, placement: ReorderPlacement) => void
}

export interface ReorderItem {
  readonly ref: (element: HTMLElement | null) => () => void
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void
  readonly "data-reorder-item": ""
}

export interface TabsReorderOptions {
  readonly axis: "x" | "y"
  // The tabs drawn, in tab bar order.
  readonly tabs: ReadonlyArray<Tab>
  // Whether a folded group's tabs are drawn, as the tab bar does with their icons.
  readonly foldedTabs: boolean
}

export interface TabsReorder {
  readonly tab: (tab: Tab) => ReorderItem
  readonly group: (group: TabGroup) => TabGroupReorder
}

export type TabClick = Pick<MouseEvent, "shiftKey" | "metaKey" | "ctrlKey">

export interface TabSelection {
  // In tab bar order, the tab on screen among them; empty unless several tabs are selected together.
  readonly tabs: ReadonlyArray<Tab>
  // For a click on a tab. With Shift it selects those of `drawn` from the tab on screen to this one, with ⌘ (Ctrl
  // elsewhere than macOS) it adds the tab or takes it out; false for a plain click, which ends the selection.
  readonly click: (tab: Tab, event: TabClick, drawn: ReadonlyArray<Tab>) => boolean
  readonly end: () => void
  // The items that act on all of them; a group they create is named in the Sessions list.
  readonly menu: ReadonlyArray<MenuItem>
}

export interface StackProps {
  readonly direction?: "column" | "row"
  readonly gap?: 0 | 1 | 1.5 | 2 | 3 | 4 | 6 | 8
  readonly align?: "start" | "center" | "end" | "stretch" | "baseline"
  readonly justify?: "start" | "center" | "end" | "between"
  readonly wrap?: boolean
  readonly grow?: boolean
  // Horizontal padding, in grid steps: lines a row up with the rows of a Tree or a ListRow.
  readonly inset?: 1 | 2
  // Padding on every side, in grid steps: 2 lines content up with a ListRow's edge.
  readonly padding?: 2 | 3
  readonly as?: "div" | "span" | "ul" | "li" | "section" | "nav"
  readonly "aria-label"?: string
  readonly "data-testid"?: string
  // Makes the stack an item `useDragReorder` moves.
  readonly reorder?: ReorderItem
  readonly children?: ReactNode
}

export interface BlockProps {
  readonly tone?: "plain" | "subtle" | "accent" | "danger" | "bubble"
  readonly padding?: 2 | 3 | 4
  // An icon button at the block's end, centred; a bubble keeps the height of one line of text.
  readonly action?: ReactNode
  readonly role?: string
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

export interface DisclosureProps {
  readonly summary: ReactNode | ((open: boolean) => ReactNode)
  readonly defaultOpen?: boolean
  // "section" heads a group of rows in a list, such as a sidebar section; "panel" heads a
  // sidebar panel, and its summary stays in view while the rows scroll.
  // "row" has no chevron: its summary brightens on hover and while open.
  readonly variant?: "default" | "section" | "panel" | "row"
  // An icon in the chevron's place, which turns into the chevron on hover, on focus and while open.
  readonly lead?: ReactNode
  // Controls at the heading's right end, before the chevron, shown on hover or focus.
  readonly actions?: ReactNode
  readonly "data-testid"?: string
  readonly children?: ReactNode
}

export interface CodeBlockProps {
  readonly text: string
  // Grows with its text instead of scrolling past a few lines.
  readonly unbounded?: boolean
  readonly "data-testid"?: string
}

export interface SetupCheckProps {
  readonly name: string
  // A 16px icon or mark.
  readonly mark: ReactNode
  readonly state: "checking" | "ready" | "missing" | "failed"
  // What was found when ready, such as a path; what is wrong otherwise.
  readonly detail: string
  // The shell command that fixes a missing one.
  readonly fix?: string
  readonly onCheck: () => void
}

export interface MeterProps {
  readonly label: string
  // 0 to 100.
  readonly value: number
  readonly valueLabel: string
  readonly detail?: string
  // The bar's colour; the accent when left out.
  readonly tone?: "attention" | "danger"
}

export interface MeterCardProps {
  readonly meters: ReadonlyArray<MeterProps>
  readonly children?: ReactNode
  readonly "data-testid"?: string
}

// A parsed answer to `/usage`: a meter for each limit, the agent's lists folded under them.
export interface UsageReportCardProps {
  readonly report: UsageReport
  readonly sessionId: string
  readonly "data-testid"?: string
}

export interface DiagramViewProps {
  readonly diagram: Diagram
  readonly sessionId: string
}

export interface EmptyMessageProps {
  readonly "data-testid"?: string
  readonly children: ReactNode
}

export interface ErrorMessageProps {
  readonly message: string
  readonly onRetry?: () => void
  // Offered in place of Retry when the way out is another action.
  readonly action?: { readonly label: string; readonly onSelect: () => void }
  readonly "data-testid"?: string
}

// The contributions of another slot, drawn inside this one.
export interface SlotComponentProps {
  readonly slot: string
  readonly props: object
  readonly tool?: string
  // The id of the one contribution to draw.
  readonly only?: string
}

// A `window` view's columns, drawn as the window's sidebar card and main area; the sidebar's width is kept per view.
export interface WindowViewLayoutProps {
  readonly sidebar: ReactNode
  readonly children: ReactNode
  readonly sidebarLabel?: string
}

// A tile in a grid that opens on a click, such as a mini-app: `footer` is a line under it, `actions` a menu in its corner.
// `attention` draws the dashed amber edge of "the user must answer"; `danger` a red one.
export interface CardProps {
  readonly tone?: "plain" | "attention" | "danger"
  readonly leading?: ReactNode
  readonly title: string
  // Cut after two lines.
  readonly description?: string
  readonly footer?: ReactNode
  readonly actions?: ReactNode
  readonly onSelect: () => void
  readonly "data-testid"?: string
}

// A labelled group of `Card`s, as many to a row as fit.
export interface CardGridProps {
  readonly label: string
  readonly children?: ReactNode
}

// The body of a page view that is a list: padded, and scrolls on its own, as a page does not.
export interface PageBodyProps {
  // Puts what it holds in the middle of the page, at the width of a sheet.
  readonly centered?: boolean
  readonly children?: ReactNode
}

// A row of a `settings.section`, drawn like the settings page's own.
export interface SettingRowProps {
  readonly title: string
  readonly description?: ReactNode
  readonly control: ReactNode
  // Under the row, such as an `ErrorMessage`.
  readonly below?: ReactNode
}

export interface SettingListProps {
  // Placeholder rows, announced with this label, replace the children.
  readonly loading?: string
  readonly children?: ReactNode
}

export const Text = hostComponent((c) => c.Text)
export const Stack = hostComponent((c) => c.Stack)
export const Block = hostComponent((c) => c.Block)
export const Disclosure = hostComponent((c) => c.Disclosure)
export const CodeBlock = hostComponent((c) => c.CodeBlock)
export const SetupCheck = hostComponent((c) => c.SetupCheck)
export const MeterCard = hostComponent((c) => c.MeterCard)
export const UsageReportCard = hostComponent((c) => c.UsageReportCard)
export const DiagramView = hostComponent((c) => c.DiagramView)
export const EmptyMessage = hostComponent((c) => c.EmptyMessage)
export const ErrorMessage = hostComponent((c) => c.ErrorMessage)
export const WindowViewLayout = hostComponent((c) => c.WindowViewLayout)
export const Card = hostComponent((c) => c.Card)
export const CardGrid = hostComponent((c) => c.CardGrid)
export const PageBody = hostComponent((c) => c.PageBody)
export const SettingRow = hostComponent((c) => c.SettingRow)
export const SettingList = hostComponent((c) => c.SettingList)
