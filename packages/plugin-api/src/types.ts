export interface UtcDateTime {
  readonly epochMilliseconds: number
}

export type Json =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json }

export type ViewPlacement = "subView" | "sheet" | "dialog" | "page" | "window"

// A view's parameters: a JSON object, which with the view's name says which view it is.
export type ViewParams = { readonly [key: string]: Json }

export interface ViewProps<P extends ViewParams = ViewParams> {
  readonly sessionId: string
  readonly params: P
  // Where the app opened this view, not always where the plugin asked.
  readonly placement: ViewPlacement
  readonly close: () => void
}

// What a view whose placements are `page` and `window` receives: it belongs to no session.
export interface OutsideSessionViewProps<P extends ViewParams = ViewParams> {
  readonly params: P
  readonly placement: "page" | "window"
  readonly close: () => void
}

export type TerminalState =
  | { readonly _tag: "running" }
  // `code` is null when a signal ended the shell.
  | { readonly _tag: "exited"; readonly code: number | null }
  | { readonly _tag: "failed"; readonly shell: string }

export type MiniAppDisplay = "page" | "window" | "background"

// One of the six project hues, by `--iv-project-hue-<n>`.
export type MiniAppAccent = "hue-0" | "hue-1" | "hue-2" | "hue-3" | "hue-4" | "hue-5"

export type MiniAppPermission =
  | "notify.show"
  | "composer.propose"
  | "sessions.read"
  | "sessions.send"
  | "sessions.create"
  | "tabs.read"
  | "transcript.read"
  | "annotations.read"
  | "annotations.write"
  | "approvals.request"
  | "methods.call"

export type MiniAppRunState =
  // No process, after a stop or before a start.
  | { readonly _tag: "stopped" }
  | { readonly _tag: "installing" }
  // `restarts` counts the restarts after exits in the restart limit's window.
  | { readonly _tag: "starting"; readonly restarts: number }
  | { readonly _tag: "running"; readonly port: number }
  | { readonly _tag: "failed"; readonly reason: string; readonly restarts: number }

// A mini-app's process from one folder; `sessionId` is set in edit mode, the run of that session's working folder.
export interface MiniAppRun {
  readonly folder: string
  readonly sessionId: string | null
  readonly projectPath: string | null
  readonly state: MiniAppRunState
}

// Why `useMiniAppRun` has no run to follow: `notTrusted` is a copy that differs from the trusted version,
// `notFound` a mini-app or folder that is gone. `text` is written for the user.
export interface MiniAppRunFailure {
  readonly kind: "notTrusted" | "notFound" | "other"
  readonly text: string
}

// `run` is undefined until the server answers; `failure` is set when it refused to attach.
export interface MiniAppRunView {
  readonly run: MiniAppRun | undefined
  readonly failure: MiniAppRunFailure | undefined
}

// `new` and `changed` wait for the user's trust; a user mini-app is always `trusted`.
export type MiniAppTrust = "trusted" | "new" | "changed"

// `id` is the mini-app's folder; `hash` is what `useTrustMiniApp` trusts. `icon` is the manifest's, an icon name or not.
export interface MiniApp {
  readonly id: string
  readonly scope: "project" | "user"
  readonly projectPath: string | null
  readonly name: string
  readonly description: string
  readonly icon: string
  readonly display: MiniAppDisplay
  readonly accent: MiniAppAccent | null
  readonly permissions: ReadonlyArray<MiniAppPermission>
  // The protected methods of plugins it lists, by full id, and what they do; one whose plugin is missing has no description.
  readonly methods: ReadonlyArray<string>
  readonly methodDescriptions?: Readonly<Record<string, string>>
  readonly commands: ReadonlyArray<{ readonly id: string; readonly title: string }>
  readonly hasEdit: boolean
  readonly trust: MiniAppTrust
  readonly permissionsChanged: boolean
  readonly hash: string
  readonly runs: ReadonlyArray<MiniAppRun>
}

// A folder under `.ivin/apps/` whose `app.json` is missing or breaks a rule; `message` says which.
export interface InvalidMiniApp {
  readonly folder: string
  readonly message: string
}

export interface MiniApps {
  readonly apps: ReadonlyArray<MiniApp>
  readonly invalid: ReadonlyArray<InvalidMiniApp>
}

// `title` is the user's name for the terminal, else the foreground process. `busy`: a process other
// than the shell runs in the foreground.
export interface Terminal {
  readonly id: string
  readonly sessionId: string
  readonly title: string
  readonly renamed: boolean
  readonly busy: boolean
  readonly state: TerminalState
}

// What the user chose to show for the project; a field left out keeps the name's creature or hue.
export interface ProjectIcon {
  readonly seed?: number
  // An index into the six project hues.
  readonly hue?: number
  // The name's first letter or the image in place of the creature.
  readonly shown?: "letter" | "image"
  // Kept while another is shown; `version` changes with each image.
  readonly image?: {
    readonly version: number
    readonly mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/svg+xml"
  }
}

export interface Project {
  // The folder, or the `.code-workspace` file.
  readonly path: string
  readonly name: string
  readonly lastOpenedAt: UtcDateTime
  readonly folders: readonly string[]
  readonly workspace: boolean
  readonly icon?: ProjectIcon
}

export interface OpenProjects {
  readonly projects: ReadonlyArray<Project>
  readonly selectedPath: string | null
}

export interface SessionTab {
  readonly projectPath: string
  readonly sessionId: string
}

// A view opened as a tab of its own, `view` being "<plugin id>/<view name>".
export interface PageTab {
  readonly projectPath: string
  readonly view: string
  readonly params: { readonly [key: string]: Json }
}

// Tell them apart with `"sessionId" in tab`.
export type Tab = SessionTab | PageTab

export type TabGroupColor = "blue" | "purple" | "teal" | "green" | "brown"

// Tabs the user put together, side by side in the tab bar; at least one.
export interface TabGroup {
  readonly id: string
  readonly name: string
  readonly color: TabGroupColor
  readonly folded: boolean
  readonly tabs: ReadonlyArray<Tab>
}

export interface Settings {
  readonly tabs: {
    readonly stopAgentOnClose: boolean
    readonly newTabPosition: "end" | "afterCurrent"
  }
  readonly worktrees: {
    readonly removeOnTabClose: boolean
    readonly newSessionFolder: "checkout" | "newWorktree"
  }
  readonly files: { readonly folderIcons: boolean }
  readonly window: {
    readonly layout: "panels" | "plane"
    readonly surface: "flat" | "relief"
    readonly colorScheme: "system" | "light" | "dark"
    // The ids of the themes used in dark and in light; one that is missing or invalid gives forest.
    readonly darkTheme: string
    readonly lightTheme: string
    readonly historyButtons: boolean
  }
  readonly sidebar: { readonly layout: "rail" | "strip" }
  readonly transcript: {
    readonly stepLine: "onHover" | "always"
    readonly messageActions: "inline" | "floating"
  }
  readonly agents: {
    readonly stopWhenIdleMinutes: number
    readonly promptSuggestions: boolean
    readonly defaultHarness: "claude" | "opencode" | "agy"
    readonly sessionMessages: "ask" | "allow"
    readonly sessionCreation: "ask" | "allow"
    readonly sessionMessageDepth: number
  }
  readonly claude: {
    readonly model: string | null
    readonly effort: string | null
    readonly permissionMode: string | null
    readonly showThinking: boolean
    readonly env: Readonly<Record<string, string>>
  }
  readonly opencode: AgentSettings
  readonly agy: AgentSettings
  readonly updates: { readonly automaticCheck: boolean; readonly beta: boolean }
  readonly webPages: { readonly maxLoaded: number; readonly agentCursorMs: number }
  // Each plugin's own settings by plugin id, as its manifest declares them.
  readonly plugins: Readonly<Record<string, Readonly<Record<string, PluginSettingValue>>>>
}

// A colour written "#rrggbb".
export type ThemeColor = string

export interface ThemeVariant {
  readonly background: ThemeColor
  readonly text: ThemeColor
  readonly accent: ThemeColor
  readonly attention: ThemeColor
  readonly danger: ThemeColor
  readonly hues: {
    readonly green: ThemeColor
    readonly blue: ThemeColor
    readonly yellow: ThemeColor
    readonly purple: ThemeColor
    readonly orange: ThemeColor
    readonly teal: ThemeColor
  }
  // ivin computes each colour below that is left out.
  readonly backgroundSubtle?: ThemeColor
  readonly backgroundCard?: ThemeColor
  readonly backgroundRaised?: ThemeColor
  readonly backgroundWindow?: ThemeColor
  readonly textProse?: ThemeColor
  readonly textMuted?: ThemeColor
  readonly textFaint?: ThemeColor
  readonly accentHover?: ThemeColor
  readonly accentContrast?: ThemeColor
  readonly syntax?: {
    readonly keyword?: ThemeColor
    readonly string?: ThemeColor
    readonly comment?: ThemeColor
    readonly number?: ThemeColor
    readonly type?: ThemeColor
    readonly function?: ThemeColor
    readonly tag?: ThemeColor
    readonly property?: ThemeColor
  }
  readonly diff?: { readonly added?: ThemeColor; readonly deleted?: ThemeColor }
  readonly terminal?: {
    readonly black?: ThemeColor
    readonly red?: ThemeColor
    readonly green?: ThemeColor
    readonly yellow?: ThemeColor
    readonly blue?: ThemeColor
    readonly magenta?: ThemeColor
    readonly cyan?: ThemeColor
    readonly white?: ThemeColor
    readonly brightBlack?: ThemeColor
    readonly brightRed?: ThemeColor
    readonly brightGreen?: ThemeColor
    readonly brightYellow?: ThemeColor
    readonly brightBlue?: ThemeColor
    readonly brightMagenta?: ThemeColor
    readonly brightCyan?: ThemeColor
    readonly brightWhite?: ThemeColor
  }
}

// The JSON of `~/.ivin/themes/<id>.json`; it has a dark variant, a light one, or both.
export interface ThemeFile {
  readonly formatVersion: 1
  readonly name: string
  readonly dark?: ThemeVariant
  readonly light?: ThemeVariant
}

// Null leaves the choice to the harness's own default.
export interface RunDefaults {
  readonly model: string | null
  readonly effort: string | null
  readonly permissionMode: string | null
}

export interface AgentSettings extends RunDefaults {
  // The environment variables the user added to the agent's processes.
  readonly env: Readonly<Record<string, string>>
}

export type PluginSettingValue =
  | boolean
  | number
  | string
  | ReadonlyArray<Readonly<Record<string, boolean | number | string>>>

export type SessionStatus =
  | "preparing_worktree"
  | "working"
  | "waiting"
  | "in_background"
  | "idle"
  | "failed"

export type RunOption = "model" | "effort" | "permissionMode"

export interface RunOptions {
  readonly model: string
  readonly effort: string
  readonly permissionMode: string
}

export interface OfferedValue {
  readonly value: string
  readonly name: string
  readonly description: string | null
}

export interface OfferedModel extends OfferedValue {
  readonly efforts: ReadonlyArray<string>
  readonly older: boolean
  // The heading it is listed under, such as the provider it runs through.
  readonly group?: string
}

export interface AgentCommand {
  readonly name: string
  readonly description: string
  readonly argumentHint: string | null
  readonly kind: "skill" | "command"
  // Where a skill comes from; null for the harness's own commands.
  readonly source: "project" | "user" | "plugin" | "built-in" | null
}

export interface HarnessRunOptions {
  readonly model: { readonly values: ReadonlyArray<OfferedModel>; readonly default: string }
  readonly effort: { readonly values: ReadonlyArray<OfferedValue>; readonly default: string }
  readonly permissionMode: {
    readonly values: ReadonlyArray<OfferedValue>
    readonly default: string
  }
}

export interface ImageRef {
  readonly id: string
  readonly number: number
  readonly mediaType: "image/png" | "image/jpeg" | "image/gif" | "image/webp"
  readonly deleted?: boolean | undefined
}

export interface ImageData extends ImageRef {
  readonly base64: string
}

// Who sent a user message the user did not type; `title` is the sending session's when it sent.
export type MessageSender =
  | { readonly _tag: "session"; readonly sessionId: string; readonly title: string }
  | { readonly _tag: "plugin"; readonly pluginId: string }
  | { readonly _tag: "miniApp"; readonly name: string }

export interface PendingMessage {
  readonly id: string
  readonly text: string
  readonly images: ReadonlyArray<ImageRef>
  readonly sender?: MessageSender | undefined
  readonly chainDepth?: number | undefined
}

export interface RelaunchFailure {
  readonly previous: RunOptions
  readonly message: string
  readonly error: string | null
}

export type SendMessageError =
  | { readonly _tag: "SessionNotFound"; readonly sessionId: string }
  | {
      readonly _tag: "WorktreeNotCreated"
      readonly sessionId: string
      readonly reason:
        | "git"
        | "fetch_timed_out"
        | "no_default_branch"
        | "not_a_worktree"
        | "not_a_project_folder"
      readonly folder?: string | undefined
      readonly gitMessage?: string | undefined
    }
  | { readonly _tag: "WorkingFolderDeleted"; readonly sessionId: string }
  | {
      readonly _tag: "ProjectNotTrusted"
      readonly path: string
      readonly folders?: ReadonlyArray<string>
    }
  | {
      readonly _tag: "HarnessNotInstalled"
      readonly sessionId: string
      readonly harness: Session["harness"]
      readonly program: string | null
    }

// The first message a plugin or a mini-app gave `sessions.create`, which was not sent.
// `error`: null for an unexpected failure.
export interface FirstMessageFailure {
  readonly message: string
  readonly error: SendMessageError | null
}

export interface BackgroundTask {
  readonly taskId: string
  readonly kind: "agent" | "command"
  readonly description: string
  readonly itemId: string
  readonly toolCallId: string
  readonly at: number
}

export interface Session {
  readonly id: string
  // The session it was created from, which may be archived or deleted since; null for any other.
  readonly parentSessionId: string | null
  // A workspace project's is the path of its `.code-workspace` file, not a folder.
  readonly projectPath: string
  readonly workingFolder: string
  readonly inWorktree: boolean
  readonly branch: string | null
  readonly started: boolean
  readonly workingFolderDeleted: boolean
  readonly title: string
  readonly harness: "claude" | "codex" | "acp" | "opencode" | "agy" | "scripted"
  readonly providerSessionId: string | null
  readonly model: string
  readonly effort: string
  readonly permissionMode: string
  readonly relaunchFailure: RelaunchFailure | null
  readonly firstMessageFailure: FirstMessageFailure | null
  readonly pendingMessages: ReadonlyArray<PendingMessage>
  readonly unreadMessages: ReadonlyArray<PendingMessage>
  readonly promptSuggestion: string | null
  readonly status: SessionStatus
  readonly waitingFor: "approval" | "question" | null
  readonly backgroundTasks: ReadonlyArray<BackgroundTask>
  readonly statusChangedAt: UtcDateTime
  readonly unseen: boolean
  readonly createdAt: UtcDateTime
  readonly lastActivityAt: UtcDateTime
  readonly archivedAt: UtcDateTime | null
  readonly lastImageNumber: number
  // The turns the agent has started, 0 before the first.
  readonly turn: number
}

// Null until the session has any usage.
export type SessionUsage = {
  // Null when the agent compacted its context after it last reported the size.
  readonly contextTokens: number | null
  readonly contextSize: number | null
  readonly model: string | null
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly costUsd: number | null
} | null

export type ChangeStatus = "modified" | "added" | "deleted" | "renamed" | "untracked"

export type GitFileStatus = "modified" | "added" | "untracked" | "deleted" | "conflicted"

export interface Change {
  readonly path: string
  readonly previousPath: string | null
  readonly status: ChangeStatus
  readonly added: number | null
  readonly deleted: number | null
}

export interface BrowsableFolder {
  readonly path: string
  // Null on a detached HEAD, or in a workspace's working folder whose worktrees differ.
  readonly branch: string | null
}

export interface GitStatusEntry {
  readonly path: string
  readonly status: GitFileStatus
}

export interface TextSearchQuery {
  readonly text: string
  readonly matchCase: boolean
  readonly wholeWord: boolean
  readonly regex: boolean
  readonly include: ReadonlyArray<string>
  readonly exclude: ReadonlyArray<string>
  readonly ignored: boolean
}

export interface TextSearchLine {
  readonly line: number
  readonly text: string
  readonly offset: number
  readonly matches: ReadonlyArray<readonly [number, number]>
}

export interface TextSearchFile {
  readonly path: string
  readonly lines: ReadonlyArray<TextSearchLine>
}

export interface FolderEntry {
  readonly name: string
  readonly kind: "folder" | "file"
  readonly ignored: boolean
}

export type AnnotationTarget =
  | { readonly _tag: "session"; readonly sessionId: string }
  | { readonly _tag: "project"; readonly projectPath: string }

export type AnnotationRole = "subject" | "related"

export interface PrAnnotationData {
  readonly url: string
  readonly relation: "created" | "referenced" | "reviewed" | "branch"
  readonly role?: AnnotationRole
  readonly title?: string
  readonly state?: "open" | "draft" | "merged" | "closed"
  readonly checks?: "pending" | "passing" | "failing"
  readonly checkCounts?: {
    readonly passed: number
    readonly failed: number
    readonly pending: number
  }
  readonly review?: "approved" | "changes_requested" | "review_required"
  readonly merge?: "ready" | "blocked" | "conflict"
  readonly activityAt?: string
  readonly error?: string
  readonly closes?: ReadonlyArray<string>
  readonly mentions?: ReadonlyArray<string>
  // The branches it merges into and from, without the remote's name.
  readonly base?: string
  readonly head?: string
  // Found from the session's branch or created in the session, whatever its relation became since.
  readonly fromBranch?: boolean
}

export interface IssueAnnotationData {
  readonly url: string
  readonly relation: "created" | "referenced" | "resolved"
  readonly role?: AnnotationRole
  readonly title?: string
  readonly state?: "open" | "completed" | "not_planned"
  readonly activityAt?: string
}

export interface CitationAnnotationData {
  readonly kind: "issue" | "pr"
  readonly number: number
}

export interface Annotation {
  readonly id: string
  readonly target: AnnotationTarget
  readonly ns: string
  readonly kind: string
  readonly data: Json
  readonly createdAt: UtcDateTime
  readonly updatedAt: UtcDateTime
}

export interface AnnotationKinds {
  readonly pr: PrAnnotationData
  readonly issue: IssueAnnotationData
  readonly citation: CitationAnnotationData
}

// The data of a kind the API defines has that kind's shape; any other kind's is JSON.
export type AnnotationDataOf<K extends string> = K extends keyof AnnotationKinds
  ? AnnotationKinds[K]
  : Json

export type AnnotationOf<K extends string> = Omit<Annotation, "data"> & {
  readonly data: AnnotationDataOf<K>
}

export interface QuestionOption {
  readonly label: string
  readonly description: string
}

export interface Question {
  readonly question: string
  readonly header: string
  readonly options: ReadonlyArray<QuestionOption>
  readonly multiSelect: boolean
}

export interface QuestionAnswer {
  readonly question: string
  readonly choices: ReadonlyArray<string>
}

interface ItemFields {
  readonly id: string
  readonly sessionId: string
  readonly position: number
  readonly at: number
}

export interface MessageItem extends ItemFields {
  readonly type: "message"
  readonly parentToolCallId?: string | undefined
  readonly role: "user" | "assistant"
  readonly text: string
  readonly images: ReadonlyArray<ImageRef>
  readonly steer: boolean
  readonly sender?: MessageSender | undefined
}

export interface ThinkingItem extends ItemFields {
  readonly type: "thinking"
  readonly parentToolCallId?: string | undefined
  readonly text: string
  // Set by a harness whose thoughts head their own step in a turn's work.
  readonly headsStep?: boolean | undefined
}

export interface ShortenedInputField {
  readonly path: string
  readonly size: number
}

export interface ToolCallFileChange {
  readonly path: string
  readonly added: number
  readonly removed: number
  readonly created: boolean | null
}

export interface Todo {
  readonly id: string
  readonly text: string
  readonly status: "pending" | "in_progress" | "completed" | "cancelled"
}

export interface ToolCallItem extends ItemFields {
  readonly type: "tool_call"
  readonly parentToolCallId?: string | undefined
  readonly toolCallId: string
  readonly name: string
  readonly kind: "command" | "read" | "edit" | "search" | "skill" | "agent" | "todo" | "other"
  readonly input: unknown
  readonly inputSizes?: ReadonlyArray<ShortenedInputField> | undefined
  readonly status: "running" | "done" | "error"
  readonly output: string | null
  readonly outputSize?: number | undefined
  readonly fileChange?: ToolCallFileChange | null | undefined
  // The agent's whole to-do list after this call, when the call changed it.
  readonly todos?: ReadonlyArray<Todo> | undefined
  // The list since then, when another agent changed one of its to-dos.
  readonly latestTodos?: ReadonlyArray<Todo> | undefined
  // The user closed the list as this call left it.
  readonly todosClosed?: boolean | undefined
}

export interface ApprovalItem extends ItemFields {
  readonly type: "approval"
  readonly requestId: string
  readonly toolCallId: string | null
  readonly name: string
  readonly input: unknown
  readonly decision: "allow" | "deny" | "unanswered" | null
  // Set when a plugin's server half asked for the approval, not the agent.
  readonly asked?: PluginApproval | undefined
  // The id of the plugin's choice picked.
  readonly choice?: string | undefined
}

export interface PluginApproval {
  readonly plugin: string
  readonly title: string
  readonly detail: string | null
  readonly choices: ReadonlyArray<{
    readonly id: string
    readonly label: string
    readonly deny?: boolean | undefined
  }>
}

export interface QuestionItem extends ItemFields {
  readonly type: "question"
  readonly requestId: string
  readonly toolCallId: string | null
  readonly questions: ReadonlyArray<Question>
  readonly status: "open" | "answered" | "declined" | "unanswered"
  readonly answers: ReadonlyArray<QuestionAnswer>
}

export interface ErrorItem extends ItemFields {
  readonly type: "error"
  readonly message: string
}

export interface InterruptionItem extends ItemFields {
  readonly type: "interruption"
}

export interface CompactionItem extends ItemFields {
  readonly type: "compaction"
  readonly status: "running" | "completed" | "failed"
  readonly auto: boolean
  readonly beforeTokens: number | null
  readonly afterTokens: number | null
  readonly reason: string | null
}

export interface WorkingFolderItem extends ItemFields {
  readonly type: "working_folder"
  readonly path: string
  readonly inWorktree: boolean
  readonly branch: string | null
  readonly cause:
    | "creation"
    | "choice"
    | "adoption"
    | "branch_picker"
    | "pick"
    | "new_conversation"
    | "new_conversation_without_history"
  readonly worktreesIgnored: boolean
}

export interface RunOptionItem extends ItemFields {
  readonly type: "run_option"
  readonly option: RunOption
  readonly from: string
  readonly to: string
  readonly fromName: string
  readonly toName: string
}

// A task the agent runs in the background: a subagent (`agent`) or a command.
export interface TaskItem extends ItemFields {
  readonly type: "task"
  readonly taskId: string
  readonly toolCallId: string
  readonly kind: "agent" | "command"
  readonly description: string
  readonly prompt?: string | undefined
  readonly status: "running" | "completed" | "failed" | "stopped"
  readonly summary: string | null
  readonly output: string | null
}

export interface TaskStopItem extends ItemFields {
  readonly type: "task_stop"
  readonly taskId: string
  readonly description: string
}

export interface DiagramLine {
  readonly text: string
  readonly category?: string
}

export interface DiagramCard {
  readonly id: string
  readonly title: string
  readonly icon?:
    | "database"
    | "archive"
    | "table"
    | "browser"
    | "app"
    | "service"
    | "model"
    | "file"
    | "person"
  readonly text?: string
  readonly lines?: ReadonlyArray<DiagramLine>
  readonly main?: boolean
  readonly steps?: ReadonlyArray<string>
}

export interface DiagramLink {
  readonly from: string
  readonly to: string
  readonly label?: string
  readonly dashed?: boolean
}

// Cards and links an agent described, which ivin places and draws.
export interface Diagram {
  readonly title: string
  readonly cards: ReadonlyArray<DiagramCard>
  readonly links: ReadonlyArray<DiagramLink>
  // Each written #rrggbb; the window's theme colours it when left out.
  readonly colors?: { readonly background: string; readonly text: string; readonly accent: string }
}

export interface DiagramItem extends ItemFields {
  readonly type: "diagram"
  readonly diagram: Diagram
}

export type TranscriptItem =
  | MessageItem
  | ThinkingItem
  | ToolCallItem
  | ApprovalItem
  | QuestionItem
  | ErrorItem
  | InterruptionItem
  | CompactionItem
  | WorkingFolderItem
  | RunOptionItem
  | TaskStopItem
  | DiagramItem

// A piece of a message's drawn text: offsets in the text the row shows, the row of actions left out.
export type TextRange = {
  readonly start: number
  readonly end: number
  // The text between them, which finds the piece again when the offsets no longer match.
  readonly text: string
}

export interface TranscriptTurn {
  // The user message that starts the turn.
  readonly id: string
  readonly position: number
  // The position of the next turn's user message; null for the last turn.
  readonly end: number | null
}

export interface MarkedItem {
  readonly id: string
  readonly position: number
}
