import type { HostComponents } from "@ivin/plugin-api/ui"
import { ActionSheet } from "../core/components/action-sheet/action-sheet.tsx"
import { KeyHints } from "../core/components/key-hints/key-hints.tsx"
import { Block } from "../core/components/block/block.tsx"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { ChangeList } from "../core/components/change-list/change-list.tsx"
import { CodeBlock } from "../core/components/code-block/code-block.tsx"
import { Dialog } from "../core/components/dialog/dialog.tsx"
import { EmptyMessage } from "../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../core/components/error-message/error-message.tsx"
import { Disclosure } from "../core/components/disclosure/disclosure.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Menu } from "../core/components/menu/menu.tsx"
import { OptionList } from "../core/components/option-list/option-list.tsx"
import { ChoiceList } from "../core/components/choice-list/choice-list.tsx"
import { Steps } from "../core/components/steps/steps.tsx"
import { Stack } from "../core/components/stack/stack.tsx"
import { MeterCard } from "../core/components/meter-card/meter-card.tsx"
import { StatusMark } from "../core/components/status-mark/status-mark.tsx"
import { SetupCheck } from "../core/components/setup-check/setup-check.tsx"
import { Text } from "../core/components/text/text.tsx"
import { Tooltip } from "../core/components/tooltip/tooltip.tsx"
import { Tree } from "../core/components/tree/tree.tsx"
import { QuickPick } from "../core/components/quick-pick/quick-pick.tsx"
import { Chips } from "../core/components/chips/chips.tsx"
import { SearchField } from "../core/components/search-field/search-field.tsx"
import { LabeledSwitch } from "../core/components/switch/labeled-switch.tsx"
import { ListRow } from "../core/components/list-row/list-row.tsx"
import { Pill } from "../core/components/pill/pill.tsx"
import { Card, CardGrid } from "../core/components/card/card.tsx"
import { LetterTile } from "../core/components/letter-tile/letter-tile.tsx"
import { PageBody } from "../core/components/page-body/page-body.tsx"
import { StatusDot } from "../core/components/status-dot/status-dot.tsx"
import { Select } from "../core/components/select/select.tsx"
import { StatusTile } from "../core/components/status-tile/status-tile.tsx"
import { ListSection } from "../core/components/list-section/list-section.tsx"
import { CommittedBase } from "../modules/file/ui/committed-base.tsx"
import { FilePath } from "../modules/file/ui/file-path.tsx"
import { ChangeChip } from "../core/components/file-changes/change-chip.tsx"
import { ChangedFiles } from "../core/components/file-changes/changed-files.tsx"
import { DiffText } from "../core/components/file-changes/diff-text.tsx"
import { SessionMarkdown } from "../modules/file/ui/session-markdown.tsx"
import { SettingList, SettingRow } from "../modules/setting/ui/setting-row.tsx"
import { SessionCardTrigger } from "../modules/session/ui/session-card.tsx"
import { ReferenceChip } from "../core/components/reference-chip/reference-chip.tsx"
import { ReferenceLine } from "../core/components/reference-chip/reference-line.tsx"
import { ReferenceSummary } from "../core/components/reference-chip/reference-summary.tsx"
import { PluginProjectMark } from "../modules/project/ui/plugin-project-mark.tsx"
import { RelativeTime } from "../modules/session/ui/relative-time.tsx"
import { PluginHarnessMark } from "../modules/session/ui/plugin-harness-mark.tsx"
import { SessionMark } from "../modules/session/ui/session-mark.tsx"
import { ComposerFrame } from "../modules/session/ui/composer-frame.tsx"
import { MessageField } from "../modules/session/ui/message-field.tsx"
import { PickWorkingFolder } from "../modules/session/ui/pick-working-folder.tsx"
import { RunOptionsMenu } from "../modules/session/ui/run-options-menu.tsx"
import { SessionLocation } from "../modules/session/ui/session-location.tsx"
import { SessionLocationPicker } from "../modules/session/ui/session-location-picker.tsx"
import {
  HostAllChanges,
  HostDiffView,
  HostFileView,
  HostTextSearchResults,
} from "./host-file-views.tsx"
import { HostTextField } from "./host-text-field.tsx"
import { HostSlot } from "./slot-renderer.tsx"
import { MessageImages } from "../modules/transcript/ui/message-images.tsx"
import { MessageText } from "../modules/transcript/ui/message-text.tsx"
import { TerminalScreen } from "../modules/terminal/ui/terminal-screen.tsx"
import { WebPage } from "../modules/web-page/ui/web-page.tsx"
import { HostTaskRun } from "../modules/transcript/ui/task-run.tsx"
import { WindowViewLayout } from "../modules/view/ui/window-view-layout.tsx"

export const hostComponents = {
  Button,
  IconButton,
  Icon,
  Menu,
  Dialog,
  Tooltip,
  Text,
  Stack,
  Block,
  Disclosure,
  CodeBlock,
  StatusMark,
  SetupCheck,
  MeterCard,
  Markdown: SessionMarkdown,
  FilePath,
  ChangeChip,
  DiffText,
  ChangedFiles,
  ActionSheet,
  KeyHints,
  OptionList,
  ChoiceList,
  Steps,
  EmptyMessage,
  ErrorMessage,
  ListRow,
  ListSection,
  SessionMark,
  HarnessMark: PluginHarnessMark,
  RelativeTime,
  ProjectMark: PluginProjectMark,
  MessageImages,
  MessageText,
  Tree,
  ChangeList,
  SearchField,
  Switch: LabeledSwitch,
  TextSearchResults: HostTextSearchResults,
  Chips,
  QuickPick,
  TextField: HostTextField,
  Slot: HostSlot,
  SessionLocation,
  SessionLocationPicker,
  CommittedBase,
  PickWorkingFolder,
  RunOptionsMenu,
  MessageField,
  ComposerFrame,
  FileView: HostFileView,
  DiffView: HostDiffView,
  AllChanges: HostAllChanges,
  TaskRun: HostTaskRun,
  WindowViewLayout,
  TerminalScreen,
  WebPage,
  StatusTile,
  Pill,
  Card,
  CardGrid,
  StatusDot,
  LetterTile,
  PageBody,
  SessionCardTrigger,
  ReferenceChip,
  ReferenceSummary,
  ReferenceLine,
  Select,
  SettingRow,
  SettingList,
} satisfies HostComponents
