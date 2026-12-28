import { createElement } from "react"
import type { ComponentType, ReactNode } from "react"
import type { Extension as EditorExtension } from "@codemirror/state"
import type {
  AgentCommand,
  Annotation,
  AnnotationDataOf,
  AnnotationOf,
  AnnotationTarget,
  ApprovalItem,
  BrowsableFolder,
  Change,
  ChangeStatus,
  CompactionItem,
  CitationAnnotationData,
  ErrorItem,
  FolderEntry,
  GitFileStatus,
  GitStatusEntry,
  HarnessRunOptions,
  ImageData,
  ImageRef,
  InterruptionItem,
  IssueAnnotationData,
  Json,
  MessageItem,
  MessageSender,
  OfferedModel,
  OfferedValue,
  OpenProjects,
  PendingMessage,
  PrAnnotationData,
  Project,
  ProjectIcon,
  Question,
  QuestionAnswer,
  QuestionItem,
  RunOption,
  RunOptionItem,
  TaskItem,
  TaskStopItem,
  Drawing,
  DrawingItem,
  MiniApp,
  MiniAppAccent,
  MiniAppDisplay,
  MiniAppPermission,
  MiniAppRun,
  MiniAppRunState,
  MiniAppRunFailure,
  MiniAppRunView,
  MiniAppTrust,
  MiniApps,
  InvalidMiniApp,
  Terminal,
  TerminalState,
  RunOptions,
  Session,
  SessionStatus,
  SessionUsage,
  SessionMessage,
  PageTab,
  SessionTab,
  Settings,
  ShortenedInputField,
  Tab as OpenTab,
  TabGroup as OpenTabGroup,
  TabGroupColor,
  ThinkingItem,
  ToolCallFileChange,
  ToolCallItem,
  TranscriptItem,
  UtcDateTime,
  ViewParams,
  ViewPlacement,
  ViewProps,
  OutsideSessionViewProps,
  WorkingFolderItem,
  TextSearchFile,
  TextSearchLine,
  TextSearchQuery,
  TextRange,
  TranscriptTurn,
  MarkedItem,
} from "./types.ts"
import type { CompletionSource } from "./components/composer.ts"
import type { DragReorderOptions, TabsReorderOptions } from "./components/layout.ts"
import type { IconName } from "./components/marks.ts"
import { HostContext, useHost } from "./host-context.ts"
import { Tab as TabComponent, TabGroup as TabGroupComponent } from "./components/frame.ts"
import type {
  AccountUsageReading,
  ActionError,
  ActionFailure,
  AgentCommandListing,
  AvailableUpdate,
  ChangeKind,
  ContributionInfo,
  ChangeListing,
  ChangeListingOf,
  CommittedChangeListing,
  DiffOnScreen,
  DiscardFailure,
  Draft,
  DraftImage,
  EntryKind,
  FileListing,
  OutsideListing,
  FolderListing,
  LineMatch,
  ProjectIconChange,
  SessionLocationLabel,
  SidebarPanel,
  TerminalSize,
  TextSearchFound,
  TextSearchResult,
  ToolCallReading,
  UiHost,
} from "./host-context.ts"

export type {
  AgentCommand,
  Annotation,
  AnnotationDataOf,
  AnnotationOf,
  AnnotationTarget,
  ApprovalItem,
  BrowsableFolder,
  Change,
  ChangeStatus,
  CompactionItem,
  CitationAnnotationData,
  ErrorItem,
  FolderEntry,
  GitFileStatus,
  GitStatusEntry,
  HarnessRunOptions,
  ImageData,
  ImageRef,
  InterruptionItem,
  IssueAnnotationData,
  Json,
  MessageItem,
  MessageSender,
  OfferedModel,
  OfferedValue,
  OpenProjects,
  PendingMessage,
  PrAnnotationData,
  Project,
  ProjectIcon,
  Question,
  QuestionAnswer,
  QuestionItem,
  RunOption,
  RunOptionItem,
  TaskItem,
  TaskStopItem,
  Drawing,
  DrawingItem,
  MiniApp,
  MiniAppAccent,
  MiniAppDisplay,
  MiniAppPermission,
  MiniAppRun,
  MiniAppRunState,
  MiniAppRunFailure,
  MiniAppRunView,
  MiniAppTrust,
  MiniApps,
  InvalidMiniApp,
  Terminal,
  TerminalState,
  RunOptions,
  Session,
  SessionStatus,
  SessionUsage,
  SessionMessage,
  PageTab,
  SessionTab,
  TabGroupColor,
  Settings,
  ShortenedInputField,
  ThinkingItem,
  ToolCallFileChange,
  ToolCallItem,
  TranscriptItem,
  UtcDateTime,
  ViewParams,
  ViewPlacement,
  ViewProps,
  OutsideSessionViewProps,
  WorkingFolderItem,
  EditorExtension,
  TextSearchFile,
  TextSearchLine,
  TextSearchQuery,
  TextRange,
  TranscriptTurn,
  MarkedItem,
  ToolCallReading,
}
// As a type, a tab of the selected project; as a component, the host's drawing of one in the tab bar.
export type Tab = OpenTab
export const Tab = TabComponent
// Likewise: a tab group of the selected project, and the host's drawing of one around its tabs.
export type TabGroup = OpenTabGroup
export const TabGroup = TabGroupComponent

export type MessageSlotItem =
  | MessageItem
  | ThinkingItem
  | ErrorItem
  | InterruptionItem
  | CompactionItem
  | WorkingFolderItem
  | RunOptionItem
  | TaskStopItem
  | DrawingItem

export interface SlotProps {
  "transcript.message": { readonly item: MessageSlotItem; readonly sessionId: string }
  // The messages exchanged with another session since the user last wrote or was asked something, as one row.
  // The app keeps whether it is open. The element of each message carries `data-exchange-item` with its id: a jump opens the row, brings that element into view and gives its id as `litId` until an animation ends in it.
  "transcript.sessionExchange": {
    readonly sessionId: string
    // `title` is the one it had when it last wrote in this exchange; null when it did not.
    readonly peer: { readonly sessionId: string; readonly title: string | null }
    readonly messages: ReadonlyArray<SessionMessage>
    // The two sessions exchanged messages before these.
    readonly continues: boolean
    readonly litId: string | null
    readonly open: boolean
    readonly onOpenChange: (open: boolean) => void
  }
  "transcript.toolCall": { readonly item: ToolCallItem; readonly sessionId: string }
  // Under the answer of a turn that ended with tool calls. `turnId` is its user message's id, as `TranscriptTurn.id`, or its first loaded item's while paging cuts the turn.
  // `isLast` is false once another turn starts, a `/compact` included.
  "transcript.turnEnd": {
    readonly sessionId: string
    readonly turnId: string
    readonly isLast: boolean
    readonly calls: ReadonlyArray<ToolCallItem>
  }
  "transcript.approval": { readonly item: ApprovalItem; readonly sessionId: string }
  "transcript.question": { readonly item: QuestionItem; readonly sessionId: string }
  // Fixed band above the transcript, under the session header.
  "transcript.top": { readonly sessionId: string }
  // Fixed band under the transcript, above the composer, beside `composer.above`.
  "transcript.bottom": { readonly sessionId: string }
  // Inside the transcript scroll, before the first loaded message, shown only once the oldest page is loaded.
  "transcript.start": { readonly sessionId: string }
  // Inside the transcript scroll, after the last row.
  "transcript.end": { readonly sessionId: string }
  // Narrow side lane beside the transcript rows; shows a dot at rest and opens on hover or focus.
  "transcript.left": { readonly sessionId: string }
  "transcript.right": { readonly sessionId: string }
  // The composer under the session's transcript, mounted again when the tab shows another session.
  "session.composer": { readonly sessionId: string }
  "composer.status": { readonly sessionId: string }
  "composer.above": {
    readonly session: Session
    readonly isEmptyComposer: (target: EventTarget | null) => boolean
  }
  // A section at the bottom of the selected project's sidebar column.
  "sidebar.section": Record<string, never>
  // A panel across the bottom of the sidebar card, under the projects and the sessions.
  "sidebar.bottom": Record<string, never>
  // A tab of the sidebar, an icon in the project row after the project select, named by the contribution's `title`.
  "sidebar.panel": Record<string, never>
  // Mounted once in the window while a project is open, for a popup such as a quick pick.
  "window.overlay": Record<string, never>
  // The plugin's section of the settings page, in place of the one generated from its manifest.
  "settings.section": Record<string, never>
  // After the session's title, on its sidebar row and on its tab.
  "session.badge": { readonly session: Session }
  // The session header's free space, between the session menu and the actions; hidden while a file covers the header in full width.
  "session.header": { readonly session: Session }
  // A section of the card that opens after a hover on the session's row or tab, under the session's summary.
  "session.card": { readonly session: Session }
  // Under the question's bubble in the card of a turn's mark; while one renders, the card drops the start of the answer.
  "transcript.markCard": { readonly sessionId: string; readonly turn: TranscriptTurn }
  // A step of the first-run onboarding, after the agent's, under the contribution's `title` and `description`.
  "onboarding.step": Record<string, never>
  // What the sidebar shows under its top row. Only the first contribution shows: a replacement declares `replaces`.
  "sidebar.body": Record<string, never>
  // What the tab bar shows after the window's buttons. Only the first contribution shows, as for `sidebar.body`.
  "tabBar.body": Record<string, never>
}

export type SlotName = keyof SlotProps

export interface SlotOptions {
  readonly order?: number
  readonly name?: string
  readonly replaces?: string
  readonly tool?: string
  // The tab's name, for a `sidebar.panel` contribution; the step's title, for an `onboarding.step`.
  readonly title?: string
  // The line under an `onboarding.step`'s title.
  readonly description?: string
  // Shown on the corner of a `sidebar.panel` tab's icon, such as a count; it renders nothing to show none.
  readonly badge?: ComponentType
  // A `sidebar.panel` tab's icon; `puzzle-piece` when left out.
  readonly icon?: IconName
  // The command that shows a `sidebar.panel`, whose key the tab's tooltip gives.
  readonly command?: string
}

export interface CommandOptions {
  readonly title: string
  // A rejected promise shows its command's title as a notification.
  // Omitted, only a component's `useCommandHandler` runs it, and the palette lists it only then.
  readonly run?: () => unknown
  readonly hideInPalette?: boolean
  // Read when the command palette opens: running the command there lists these instead of calling `run`. Null leaves the command out of the palette.
  readonly choices?: () => CommandChoices | null
}

export interface CommandChoice {
  readonly id: string
  readonly label: string
  // Faint text after the label.
  readonly detail?: string
  // Checked, and highlighted when the choices open.
  readonly current?: boolean
}

export interface CommandChoices {
  readonly placeholder: string
  readonly items: ReadonlyArray<CommandChoice>
  readonly pick: (id: string) => unknown
}

export type NotificationKind = "error" | "warning" | "info" | "success"

export interface NotifyOptions {
  // Defaults to "error".
  readonly kind?: NotificationKind
  readonly message: string
  readonly action?: { readonly label: string; readonly onClick: () => void }
}

export interface KeybindingOptions {
  // `mod` is ⌘ on macOS and Ctrl elsewhere: "mod+shift+p", "escape".
  readonly key: string
  readonly command: string
  // An area of the window, such as "composer"; everywhere when absent.
  readonly when?: string
}

export interface FileIconRow {
  readonly name: string
  readonly folder: boolean
  readonly open: boolean
}

export interface TextReferenceProps {
  // What the pattern matched.
  readonly text: string
  readonly sessionId: string
  // What the component draws until it knows better: `text`, or the link a bare URL was.
  readonly fallback: ReactNode
}

export interface TextReference {
  // Never matches inside code or a link, except a bare URL it matches whole. Its flags are kept, with `g` added.
  readonly pattern: RegExp
  readonly component: ComponentType<TextReferenceProps>
}

export interface TranscriptSelection {
  readonly sessionId: string
  readonly text: string
  // The transcript items the selection covers, in transcript order.
  readonly itemIds: ReadonlyArray<string>
  // The selection's piece of each message it covers that is drawn as its own row (a user message, or an answer of a turn that ended).
  readonly parts: ReadonlyArray<TranscriptSelectionPart>
}

export interface TranscriptSelectionPart extends TextRange {
  readonly itemId: string
  readonly position: number
  readonly role: "user" | "assistant"
}

export interface TranscriptSelectionAction {
  readonly on: "selection"
  readonly title: string
  readonly icon: IconName
  // A throw or a rejection is written to the plugin's log.
  readonly run: (selection: TranscriptSelection) => unknown
}

export interface TranscriptMessage {
  readonly sessionId: string
  readonly item: MessageItem
}

export interface TranscriptMessageAction {
  readonly on: "message"
  // Both roles when absent.
  readonly role?: "user" | "assistant"
  readonly title: string
  readonly icon: IconName
  // A throw or a rejection is written to the plugin's log.
  readonly run: (message: TranscriptMessage) => unknown
  // Called on each render of the button; true draws `pressed` in place of the title and icon.
  readonly usePressed?: (message: TranscriptMessage) => boolean
  readonly pressed?: { readonly title: string; readonly icon: IconName }
}

export type TranscriptAction = TranscriptSelectionAction | TranscriptMessageAction

export type TranscriptRowDecision = "show" | "hide" | "fold"

export type TranscriptRowFilter = (item: TranscriptItem) => TranscriptRowDecision

export interface TranscriptMarks {
  // Called on each render of the column of marks; the turns holding these items take the marked colour.
  readonly useMarked: (sessionId: string) => ReadonlyArray<MarkedItem>
}

export interface MessageMark {
  readonly icon: IconName
  readonly label: string
  // Makes the icon a button; absent, it is drawn only.
  readonly run?: () => unknown
}

export interface MessageMarks {
  // Called on each render of a user message or an answer; its icon shows in the message's left gutter, and by the question's bubble in its mark's card.
  readonly useMark: (sessionId: string, itemId: string) => MessageMark | null
}

export interface HighlightedRange extends TextRange {
  // Shown over the range's first line while the pointer is on the range.
  readonly action?: {
    readonly title: string
    readonly icon: IconName
    readonly run: () => unknown
  }
}

export interface Highlights {
  // Called on each render of a user message or an answer.
  readonly useRanges: (sessionId: string, itemId: string) => ReadonlyArray<HighlightedRange>
}

// What the transcript says of the calls to one of the plugin's agent tools, in place of the name the agent gives it.
export interface AgentToolWords {
  readonly icon: IconName
  // A row's text: "Read the page" once the call succeeded; "Reading the page" while it runs or when it failed, before the word "failed".
  // `input` is what the agent wrote, so any field may be missing or of another type.
  readonly label: (input: Readonly<Record<string, unknown>>, succeeded: boolean) => string
  // The step's summary says it once for all the calls that share it: "using the browser", "used the browser".
  readonly summary: { readonly running: string; readonly done: string }
}

// Null leaves the row to the next `fileIcons` contribution, then to the `Tree`'s own icon.
export type FileIcon = (row: FileIconRow) => ReactNode | null

// What closing a view asks first.
export interface CloseConfirmation {
  readonly title: string
  readonly description?: string
  // The button that closes, drawn as a danger button.
  readonly confirmLabel: string
}

export interface ViewClosing {
  // Asks before the user closes the view, or before its session moves to another working folder; null closes at once.
  readonly confirmation: CloseConfirmation | null
  // Runs once the user has closed the view, not when it moves to another placement.
  readonly onClose?: () => void
}

// What changes while a view is open, beyond its parameters.
export interface ViewLive {
  // The view's tab title, in place of `ViewOptions.title`.
  readonly title?: string
  // Adds Rename to the view's tab menu and a double click on its title; receives the name trimmed, `null` when the user emptied it.
  readonly rename?: (name: string | null) => void
  readonly closing?: ViewClosing
  // The web address the view shows now: a web link the user clicks to it selects this view.
  readonly url?: string
  // Drawn in place of the tab's icon, in the accent colour, while the view is not on screen: something happens in it.
  readonly activity?: { readonly icon: IconName; readonly label: string }
}

export interface ViewOptions {
  readonly component: ComponentType<ViewProps>
  // A hook the host calls in a component mounted for every open view of the session, selected or not.
  readonly useLive?: (props: Pick<ViewProps, "sessionId" | "params">) => ViewLive
  // The view's tab; the manifest's title when absent.
  readonly title?: (params: ViewParams) => string
  // A word drawn fainter after the title, such as `diff`.
  readonly detail?: (params: ViewParams) => string | null
  // The view's tab icon; the manifest's icon when absent.
  readonly icon?: (params: ViewParams) => ReactNode
}

// For a view declared with `page` and `window`, which belongs to no session.
export interface OutsideSessionViewOptions extends Omit<ViewOptions, "component" | "useLive"> {
  readonly component: ComponentType<OutsideSessionViewProps>
  readonly useLive?: (props: Pick<OutsideSessionViewProps, "params">) => ViewLive
}

export interface SessionAction {
  readonly title: string
  // A component is drawn inside the app's button, in a 14px box.
  readonly icon: IconName | ComponentType<{ readonly sessionId: string }>
  // Run on a click; required unless `card` is given.
  readonly command?: string
  // Opens on a click, on the button's left, in place of running the command.
  readonly card?: ComponentType<{ readonly sessionId: string; readonly close: () => void }>
  // Buttons go by ascending order, 0 by default; launchers sit at 0 too, after every button of that order.
  readonly order?: number
  // Called on each render of the button; true draws it pressed.
  readonly usePressed?: (sessionId: string) => boolean
  // Called on each render of the button; above 0, the app draws it on the icon's corner.
  readonly useCount?: (sessionId: string) => number
}

// An entry of the "+" menu in the sub-view row: it runs `command`, such as one that opens the plugin's view.
export interface ViewLauncher {
  readonly title: string
  readonly icon: IconName
  readonly command: string
}

export interface OpenViewOptions {
  // Where to open when the user's setting for the view does not decide; one of the view's placements.
  readonly placement?: ViewPlacement
}

export interface OpenOutsideSessionOptions {
  readonly placement?: "page" | "window"
}

export interface UiContext {
  readonly pluginId: string
  readonly slots: {
    add: <S extends SlotName>(
      slot: S,
      component: ComponentType<SlotProps[S]>,
      options?: SlotOptions,
    ) => void
  }
  readonly commands: {
    register: (id: string, command: CommandOptions) => void
  }
  // A temporary notification in the session's chat, for what has no place of its own on screen.
  readonly notify: (notification: NotifyOptions) => void
  // Made by the server, to a host the manifest's `permissions.fetch` declares; the window's own `fetch` reaches no other origin.
  readonly fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
  // A default keybinding, which the user's ~/.ivin/keybindings.json can change.
  readonly keybindings: {
    add: (keybinding: KeybindingOptions) => void
  }
  // CodeMirror extensions for the editor of every open file, built from `@ivin/plugin-api/editor`.
  readonly editorExtensions: {
    add: (extension: EditorExtension) => void
  }
  // The icon of each row of the Files tab's tree; an `<img>` is drawn at `--iv-tree-icon-size`.
  readonly fileIcons: {
    add: (icon: FileIcon) => void
  }
  // Draws each match of `pattern` in the text of the user's messages and the agent's answers.
  readonly textReferences: {
    add: (reference: TextReference) => void
  }
  // A row of the menu the app opens under text the user selected in the transcript (`on: "selection"`), or a button of the row under a message (`on: "message"`), after those added before it.
  readonly transcriptActions: {
    add: (action: TranscriptAction) => void
  }
  readonly agentTools: {
    // `name` is the one the plugin's server half registers the method with. The words stay on past calls when the method is no longer registered.
    describe: (name: string, words: AgentToolWords) => void
  }
  readonly transcript: {
    // Pure, synchronous filter applied before rendering each transcript item; "hide" omits it, "fold" shows it behind the host's one-line fold.
    // Returns a disposer that removes the filter.
    addFilter: (filter: TranscriptRowFilter) => () => void
  }
  // Which turns' marks the column of marks draws in the marked colour; the app picks the colour.
  readonly transcriptMarks: {
    add: (marks: TranscriptMarks) => void
  }
  // An icon in the left gutter of a user message or an answer, hidden while its row of actions shows.
  readonly messageMarks: {
    add: (marks: MessageMarks) => void
  }
  // Ranges of a message's text the app draws as highlighted, line by line.
  readonly highlights: {
    add: (highlights: Highlights) => void
  }
  // A button of the column at the top of the transcript's right edge, which runs the command for the session on screen. Every launcher added with `views.addLauncher` is one too.
  readonly sessionActions: {
    add: (action: SessionAction) => void
  }
  // A hook the composer's message field calls on each render; undefined opens nothing.
  readonly completions: {
    add: (useCompletion: CompletionSource) => void
  }
  readonly views: {
    // The component of a view the manifest declares under `ivin.views`; refused for any other name.
    register: {
      (name: string, view: ViewOptions): void
      (name: string, view: OutsideSessionViewOptions): void
    }
    // Adds an entry to the "+" menu of the sub-view row; the menu shows the command's key as the entry's hint.
    addLauncher: (launcher: ViewLauncher) => void
    // Opens a view of any plugin for the session, `view` as `"<plugin>/<view>"`.
    open: (
      sessionId: string,
      view: string,
      params: ViewParams,
      options?: OpenViewOptions,
    ) => Promise<ActionFailure | undefined>
    // Opens a view declared with `page` or `window`, which belongs to no session: as a tab of the
    // selected project, or over the whole window. An equal view that is open is selected instead.
    openOutsideSession: (
      view: string,
      params: ViewParams,
      options?: OpenOutsideSessionOptions,
    ) => Promise<ActionFailure | undefined>
  }
  // The URL of a file of the plugin's folder, for an `<img>`; `path` is relative to that folder.
  readonly fileUrl: (path: string) => string
  readonly sidebar: {
    // Opens the sidebar on this plugin's `sidebar.panel` contribution of that name.
    showPanel: (name?: string) => void
  }
}

export type UiPlugin = (ctx: UiContext) => void

export const defineUi = (activate: UiPlugin): UiPlugin => activate

export type {
  ActionError,
  ActionFailure,
  AgentCommandListing,
  AccountUsageReading,
  AvailableUpdate,
  ChangeKind,
  ContributionInfo,
  ChangeListing,
  ChangeListingOf,
  CommittedChangeListing,
  DiffOnScreen,
  DiscardFailure,
  Draft,
  DraftImage,
  EntryKind,
  FileListing,
  OutsideListing,
  FolderListing,
  LineMatch,
  ProjectIconChange,
  SessionLocationLabel,
  SidebarPanel,
  TerminalSize,
  TextSearchFound,
  TextSearchResult,
  UiHost,
}
// A star, so that `declare module "@ivin/plugin-api/ui"` can augment `PluginMethods`.
export type * from "./methods.ts"
export * from "./components/composer.ts"
export * from "./components/controls.ts"
export * from "./components/files.ts"
export * from "./components/frame.ts"
export * from "./components/host-components.ts"
export * from "./components/layout.ts"
export * from "./components/lists.ts"
export * from "./components/marks.ts"
export * from "./components/session.ts"
export * from "./components/sheets.ts"
export * from "./components/surfaces.ts"
export { fileChangeHunksOf, fileChangeOf, type FileChangeCall } from "./file-changes.ts"
export { entryNameProblem, freeCopyName, pasteName, type EntryNameProblem } from "./file-name.ts"
export { roleOf, type AnnotationRole } from "./annotation-role.ts"
export { prStatusPills, type PrStatus, type StatusPill } from "./pr-status-pills.ts"
export {
  parseUsageReport,
  usageTone,
  type UsageGroup,
  type UsageMeter,
  type UsageReport,
  type UsageTable,
  type UsageTip,
} from "./usage-report.ts"
export const Slot = <S extends SlotName>(props: {
  readonly slot: S
  readonly props: SlotProps[S]
  readonly tool?: string
  // Draws only the contribution with this id, as `useContributions` gives it.
  readonly only?: string
}) => createElement(useHost().components.Slot, props)

export const UiHostProvider = ({ host, children }: { host: UiHost; children?: ReactNode }) =>
  createElement(HostContext.Provider, { value: host }, children)

export const useSession = (sessionId: string) => useHost().useSession(sessionId)
export const useSessions = () => useHost().useSessions()
export const useParentSession = (sessionId: string) => useHost().useParentSession(sessionId)
export const useRestoreSession = () => useHost().useRestoreSession()
export const useProjects = () => useHost().useProjects()
export const useSelectedSessionId = () => useHost().useSelectedSessionId()
export const useTabs = () => useHost().useTabs()
export const useTabGroups = () => useHost().useTabGroups()
export const useSessionListStatus = () => useHost().useSessionListStatus()
export const useOpenTab = () => useHost().useOpenTab()
export const useMoveTab = () => useHost().useMoveTab()
export const useTabsReorder = (options: TabsReorderOptions) => useHost().useTabsReorder(options)
export const useTabGroupMenu = (tab: OpenTab) => useHost().useTabGroupMenu(tab)
export const useTabSelection = () => useHost().useTabSelection()
export const useDragReorder = (options: DragReorderOptions) => useHost().useDragReorder(options)
export const usePendingApproval = (sessionId: string) => useHost().usePendingApproval(sessionId)
export const usePendingQuestion = (sessionId: string) => useHost().usePendingQuestion(sessionId)
export const useUsage = (sessionId: string) => useHost().useUsage(sessionId)
export const useAnnotations = <K extends string>(sessionId: string, kind: K) =>
  useHost().useAnnotations(sessionId, kind) as ReadonlyArray<AnnotationOf<K>>
export const useRemoveAnnotation = () => useHost().useRemoveAnnotation()
export const useCallMethod = () => useHost().useCallMethod()
export const useAnswerApproval = (sessionId: string) => useHost().useAnswerApproval(sessionId)
export const useAnswerQuestion = (sessionId: string) => useHost().useAnswerQuestion(sessionId)
export const useSessionActions = (session: Session) => useHost().useSessionActions(session)
export const useAllSessionsActions = (sessions: ReadonlyArray<Session>) =>
  useHost().useAllSessionsActions(sessions)
export const useRenameSession = (session: Session) => useHost().useRenameSession(session)
export const useSessionLocation = (session: Session) => useHost().useSessionLocation(session)
export const useDraft = (sessionId: string) => useHost().useDraft(sessionId)
export const useQuoteInDraft = () => useHost().useQuoteInDraft()
export const useSendMessage = (sessionId: string) => useHost().useSendMessage(sessionId)
export const useTellParent = (sessionId: string) => useHost().useTellParent(sessionId)
export const useFirstMessageFailure = (sessionId: string) =>
  useHost().useFirstMessageFailure(sessionId)
export const useRecallMessage = (sessionId: string) => useHost().useRecallMessage(sessionId)
export const useTakeUnreadMessages = (sessionId: string) =>
  useHost().useTakeUnreadMessages(sessionId)
export const useInterruptSession = (sessionId: string) => useHost().useInterruptSession(sessionId)
export const useSendNow = (sessionId: string) => useHost().useSendNow(sessionId)
export const useWithdrawMessage = (sessionId: string) => useHost().useWithdrawMessage(sessionId)
export const useOfferedRunOptions = (sessionId: string) => useHost().useOfferedRunOptions(sessionId)
export const useSetRunOptions = (sessionId: string) => useHost().useSetRunOptions(sessionId)
export const useHarnesses = () => useHost().useHarnesses()
export const useSetHarness = (sessionId: string) => useHost().useSetHarness(sessionId)
export const useCommandHandler = (
  commandId: string,
  run: () => void,
  enabled?: boolean | (() => boolean),
) => useHost().useCommandHandler(commandId, run, enabled)
export const useKeyHint = (title: string, commandId: string) =>
  useHost().useKeyHint(title, commandId)
export const useRunCommand = () => useHost().useRunCommand()
export const useListFolder = () => useHost().useListFolder()
export const useOpenView = () => useHost().useOpenView()
export const useOpenFile = () => useHost().useOpenFile()
export const useJumpToItem = () => useHost().useJumpToItem()
export const useCreateEntry = () => useHost().useCreateEntry()
export const useMoveEntry = () => useHost().useMoveEntry()
export const useCopyEntry = () => useHost().useCopyEntry()
export const useTrashEntry = () => useHost().useTrashEntry()
export const useRevealEntry = () => useHost().useRevealEntry()
export const useAgentCommands = (sessionId: string) => useHost().useAgentCommands(sessionId)
export const useAccountUsage = (sessionId: string) => useHost().useAccountUsage(sessionId)
export const useListFiles = () => useHost().useListFiles()
export const useListOutsideFolder = () => useHost().useListOutsideFolder()
export const useBrowsableFolders = (sessionId: string) => useHost().useBrowsableFolders(sessionId)
export const useFolderChanges = (
  sessionId: string,
  onChange: (paths: ReadonlyArray<string>) => void,
  folder?: string,
) => useHost().useFolderChanges(sessionId, onChange, folder)
export const useGitStatus = (sessionId: string, folder?: string) =>
  useHost().useGitStatus(sessionId, folder)
export const useFileOnScreen = (sessionId: string, folder?: string) =>
  useHost().useFileOnScreen(sessionId, folder)
export const useFolderToReveal = (sessionId: string) => useHost().useFolderToReveal(sessionId)
export const useTextSearch = (sessionId: string, query: TextSearchQuery | null, folder?: string) =>
  useHost().useTextSearch(sessionId, query, folder)
export const useChanges = <K extends ChangeKind>(sessionId: string, kind: K) =>
  useHost().useChanges(sessionId, kind)
export const useOpenDiff = () => useHost().useOpenDiff()
export const useDiffOnScreen = (sessionId: string) => useHost().useDiffOnScreen(sessionId)
export const useTask = (sessionId: string, taskId: string) => useHost().useTask(sessionId, taskId)
export const useAgentToolLabel = (item: ToolCallItem) => useHost().useAgentToolLabel(item)
export const useTranscriptItems = (sessionId: string, itemIds: ReadonlyArray<string>) =>
  useHost().useTranscriptItems(sessionId, itemIds)
export const useSessionConversation = (sessionId: string, peerId: string) =>
  useHost().useSessionConversation(sessionId, peerId)
export const useTaskOutput = (sessionId: string, taskId: string) =>
  useHost().useTaskOutput(sessionId, taskId)
export const useReadToolCall = () => useHost().useReadToolCall()
export const useSettings = () => useHost().useSettings()
export const useDiscardChanges = () => useHost().useDiscardChanges()
export const useTerminals = (sessionId: string) => useHost().useTerminals(sessionId)
export const useTerminal = (sessionId: string, terminalId: string) =>
  useHost().useTerminal(sessionId, terminalId)
export const useOpenTerminal = () => useHost().useOpenTerminal()
export const useRestartTerminal = () => useHost().useRestartTerminal()
export const useRenameTerminal = () => useHost().useRenameTerminal()
export const useCloseTerminal = () => useHost().useCloseTerminal()
export const useMiniApps = (projectPath: string | null) => useHost().useMiniApps(projectPath)
export const useMiniAppRun = (
  appId: string,
  folder?: string,
  enabled?: boolean,
  retryOn?: string,
  projectPath?: string,
) => useHost().useMiniAppRun(appId, folder, enabled, retryOn, projectPath)
export const useMiniAppOutput = (appId: string, folder?: string, projectPath?: string) =>
  useHost().useMiniAppOutput(appId, folder, projectPath)
export const useStartMiniApp = () => useHost().useStartMiniApp()
export const useStopMiniApp = () => useHost().useStopMiniApp()
export const useRestartMiniApp = () => useHost().useRestartMiniApp()
export const useTrustMiniApp = () => useHost().useTrustMiniApp()
export const useTrustProjectFully = () => useHost().useTrustProjectFully()
export const useStartMiniAppEdit = () => useHost().useStartMiniAppEdit()
export const useOpenMiniAppWindow = () => useHost().useOpenMiniAppWindow()
export const useCloseMiniAppWindow = () => useHost().useCloseMiniAppWindow()
export const useKeepWebPage = (pageKey: string) => useHost().useKeepWebPage(pageKey)
export const useWebPageAgent = (pageKey: string) => useHost().useWebPageAgent(pageKey)
export const useContributions = (slot: SlotName) => useHost().useContributions(slot)
export const useSelectProject = () => useHost().useSelectProject()
export const useOpenFolder = () => useHost().useOpenFolder()
export const useCloseProject = () => useHost().useCloseProject()
export const useSetProjectIcon = () => useHost().useSetProjectIcon()
export const useWaitingCounts = () => useHost().useWaitingCounts()
export const useSidebarPanel = () => useHost().useSidebarPanel()
export const useShowArchivedSessions = () => useHost().useShowArchivedSessions()
export const useArchivedSessionsShown = () => useHost().useArchivedSessionsShown()
export const useAvailableUpdate = () => useHost().useAvailableUpdate()
export const useCloseTab = () => useHost().useCloseTab()
export const useSelectPageTab = () => useHost().useSelectPageTab()
export { isIconName } from "./is-icon-name.ts"
export { splitBlocks, withBlockLabels, type MessageBlock } from "./message-block.ts"
export type { MessageQuote } from "./message-quote.ts"
export type { ThemeColor, ThemeFile, ThemeVariant } from "./types.ts"
export { miniAppTile } from "./mini-app-tile.ts"
export { approvalSubject, formatToolInput } from "./format-tool-input.ts"
export { statusLabel } from "./status-label.ts"
export { waitingTone } from "./waiting-tone.ts"
export { useFileList } from "./use-file-list.ts"
export { useNow } from "./use-now.ts"
export { useOutsideFolder } from "./use-outside-folder.ts"
export {
  indexFiles,
  rankFiles,
  rankNames,
  type FileIndex,
  type RankedFile,
  type RankedName,
} from "./rank-files.ts"
export { keyOfTab, tabSegments, type TabSegment } from "./tab-segments.ts"
