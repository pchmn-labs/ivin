import type { ComponentType } from "react"
import type {
  ComposerFrameProps,
  MarkdownProps,
  MessageFieldProps,
  MessageImagesProps,
  MessageTextProps,
  RunOptionsMenuProps,
  StatusPopoverProps,
} from "./composer.ts"
import type {
  CollapsibleProps,
  NoProps,
  ProjectIconPickerProps,
  ProjectRailProps,
  ProjectSelectProps,
  ProjectStripProps,
  ResizeHandleProps,
  SplitProps,
  TabListProps,
  TabProps,
  TabGroupProps,
  TabsProps,
  UpdateButtonProps,
} from "./frame.ts"
import type {
  ButtonProps,
  ChipsProps,
  DialogProps,
  IconButtonProps,
  MenuProps,
  QuickPickProps,
  SearchFieldProps,
  SelectProps,
  CheckboxProps,
  SwitchProps,
  TextFieldProps,
  TooltipProps,
} from "./controls.ts"
import type {
  AllChangesProps,
  ChangeChipProps,
  ChangedFilesProps,
  DiffTextProps,
  DiffViewProps,
  FilePathProps,
  FileViewProps,
  TextSearchResultsProps,
} from "./files.ts"
import type {
  BlockProps,
  CardGridProps,
  CardProps,
  CodeBlockProps,
  DisclosureProps,
  EmptyMessageProps,
  ErrorMessageProps,
  MeterCardProps,
  DiagramViewProps,
  UsageReportCardProps,
  PageBodyProps,
  SettingListProps,
  SettingRowProps,
  SetupCheckProps,
  SlotComponentProps,
  StackProps,
  TextProps,
  WindowViewLayoutProps,
} from "./layout.ts"
import type {
  ChangeListProps,
  ListRowProps,
  ListSectionProps,
  ReferenceChipProps,
  ReferenceLineProps,
  ReferenceSummaryProps,
  TreeProps,
} from "./lists.ts"
import type {
  HarnessMarkProps,
  IconProps,
  LetterTileProps,
  PillProps,
  ProjectMarkProps,
  RelativeTimeProps,
  SessionMarkProps,
  StatusDotProps,
  StatusMarkProps,
  StatusTileProps,
} from "./marks.ts"
import type {
  CommittedBaseProps,
  PickWorkingFolderProps,
  SessionActionsProps,
  SessionCardTriggerProps,
  SessionLocationPickerProps,
  SessionLocationProps,
  TaskRunProps,
  TurnMarksProps,
} from "./session.ts"
import type {
  ActionSheetProps,
  ChoiceListProps,
  KeyHintsProps,
  LineSheetProps,
  LineSheetRowProps,
  OptionListProps,
  StepsProps,
} from "./sheets.ts"
import type { TerminalScreenProps, WebPageProps } from "./surfaces.ts"

export interface HostComponents {
  readonly Button: ComponentType<ButtonProps>
  readonly IconButton: ComponentType<IconButtonProps>
  readonly Icon: ComponentType<IconProps>
  readonly Menu: ComponentType<MenuProps>
  readonly Dialog: ComponentType<DialogProps>
  readonly Tooltip: ComponentType<TooltipProps>
  readonly Text: ComponentType<TextProps>
  readonly Stack: ComponentType<StackProps>
  readonly Block: ComponentType<BlockProps>
  readonly Disclosure: ComponentType<DisclosureProps>
  readonly CodeBlock: ComponentType<CodeBlockProps>
  readonly StatusMark: ComponentType<StatusMarkProps>
  readonly SetupCheck: ComponentType<SetupCheckProps>
  readonly MeterCard: ComponentType<MeterCardProps>
  readonly DiagramView: ComponentType<DiagramViewProps>
  readonly UsageReportCard: ComponentType<UsageReportCardProps>
  readonly Markdown: ComponentType<MarkdownProps>
  readonly FilePath: ComponentType<FilePathProps>
  readonly ChangeChip: ComponentType<ChangeChipProps>
  readonly DiffText: ComponentType<DiffTextProps>
  readonly ChangedFiles: ComponentType<ChangedFilesProps>
  readonly ActionSheet: ComponentType<ActionSheetProps>
  readonly LineSheet: ComponentType<LineSheetProps>
  readonly LineSheetRow: ComponentType<LineSheetRowProps>
  readonly KeyHints: ComponentType<KeyHintsProps>
  readonly OptionList: ComponentType<OptionListProps>
  readonly ChoiceList: ComponentType<ChoiceListProps>
  readonly Steps: ComponentType<StepsProps>
  readonly EmptyMessage: ComponentType<EmptyMessageProps>
  readonly ErrorMessage: ComponentType<ErrorMessageProps>
  readonly ListRow: ComponentType<ListRowProps>
  readonly ListSection: ComponentType<ListSectionProps>
  readonly SessionMark: ComponentType<SessionMarkProps>
  readonly HarnessMark: ComponentType<HarnessMarkProps>
  readonly RelativeTime: ComponentType<RelativeTimeProps>
  readonly ProjectMark: ComponentType<ProjectMarkProps>
  readonly MessageImages: ComponentType<MessageImagesProps>
  readonly MessageText: ComponentType<MessageTextProps>
  readonly Tree: ComponentType<TreeProps>
  readonly ChangeList: ComponentType<ChangeListProps>
  readonly SearchField: ComponentType<SearchFieldProps>
  readonly Switch: ComponentType<SwitchProps>
  readonly Checkbox: ComponentType<CheckboxProps>
  readonly TextSearchResults: ComponentType<TextSearchResultsProps>
  readonly Chips: ComponentType<ChipsProps>
  readonly QuickPick: ComponentType<QuickPickProps>
  readonly TextField: ComponentType<TextFieldProps>
  readonly Slot: ComponentType<SlotComponentProps>
  readonly SessionLocation: ComponentType<SessionLocationProps>
  readonly SessionLocationPicker: ComponentType<SessionLocationPickerProps>
  readonly CommittedBase: ComponentType<CommittedBaseProps>
  readonly PickWorkingFolder: ComponentType<PickWorkingFolderProps>
  readonly RunOptionsMenu: ComponentType<RunOptionsMenuProps>
  readonly MessageField: ComponentType<MessageFieldProps>
  readonly ComposerFrame: ComponentType<ComposerFrameProps>
  readonly StatusPopover: ComponentType<StatusPopoverProps>
  readonly FileView: ComponentType<FileViewProps>
  readonly DiffView: ComponentType<DiffViewProps>
  readonly AllChanges: ComponentType<AllChangesProps>
  readonly TaskRun: ComponentType<TaskRunProps>
  readonly WindowViewLayout: ComponentType<WindowViewLayoutProps>
  readonly TerminalScreen: ComponentType<TerminalScreenProps>
  readonly WebPage: ComponentType<WebPageProps>
  readonly StatusTile: ComponentType<StatusTileProps>
  readonly Pill: ComponentType<PillProps>
  readonly Card: ComponentType<CardProps>
  readonly CardGrid: ComponentType<CardGridProps>
  readonly StatusDot: ComponentType<StatusDotProps>
  readonly LetterTile: ComponentType<LetterTileProps>
  readonly PageBody: ComponentType<PageBodyProps>
  readonly SessionCardTrigger: ComponentType<SessionCardTriggerProps>
  readonly ReferenceChip: ComponentType<ReferenceChipProps>
  readonly ReferenceSummary: ComponentType<ReferenceSummaryProps>
  readonly ReferenceLine: ComponentType<ReferenceLineProps>
  readonly Select: ComponentType<SelectProps>
  readonly SettingRow: ComponentType<SettingRowProps>
  readonly SettingList: ComponentType<SettingListProps>
  readonly Tabs: ComponentType<TabsProps>
  readonly TabList: ComponentType<TabListProps>
  readonly Tab: ComponentType<TabProps>
  readonly TabGroup: ComponentType<TabGroupProps>
  readonly ProjectSelect: ComponentType<ProjectSelectProps>
  readonly ProjectStrip: ComponentType<ProjectStripProps>
  readonly ProjectRail: ComponentType<ProjectRailProps>
  readonly ProjectIconPicker: ComponentType<ProjectIconPickerProps>
  // The selected project's "…" button and its menu.
  readonly ProjectActionsMenu: ComponentType<NoProps>
  // The selected project's archived sessions, with a button back to its panels.
  readonly ArchivedSessions: ComponentType<NoProps>
  // Nothing while no update is available.
  readonly UpdateButton: ComponentType<UpdateButtonProps>
  readonly SettingsButton: ComponentType<NoProps>
  // Back and Forward through the sessions shown; nothing where the sidebar's top row holds them.
  readonly HistoryButtons: ComponentType<NoProps>
  readonly Split: ComponentType<SplitProps>
  readonly ResizeHandle: ComponentType<ResizeHandleProps>
  readonly Collapsible: ComponentType<CollapsibleProps>
  readonly TurnMarks: ComponentType<TurnMarksProps>
  readonly SessionActions: ComponentType<SessionActionsProps>
}
