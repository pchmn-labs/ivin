import { createContext, useContext, type ReactNode } from "react"
import type {
  AgentCommand,
  Annotation,
  ApprovalItem,
  BrowsableFolder,
  Change,
  FolderEntry,
  GitStatusEntry,
  HarnessRunOptions,
  ImageData,
  MiniAppRunView,
  MiniApps,
  OpenProjects,
  PageTab,
  QuestionAnswer,
  QuestionItem,
  RunOptions,
  Session,
  SessionMessage,
  SessionUsage,
  Settings,
  Tab,
  TabGroup,
  TaskItem,
  Terminal,
  ToolCallItem,
  TextSearchFile,
  TranscriptItem,
  TextRange,
  TextSearchQuery,
  ViewParams,
  ViewPlacement,
} from "./types.ts"
import type { MenuItem } from "./components/controls.ts"
import type { HostComponents } from "./components/host-components.ts"
import type {
  DragReorderOptions,
  TabsReorder,
  TabsReorderOptions,
  TabSelection,
  ErrorMessageProps,
  ReorderItem,
  ReorderPlacement,
} from "./components/layout.ts"
import type { HarnessChoice } from "./components/composer.ts"
import type { MessageQuote } from "./message-quote.ts"
import type { IconName } from "./components/marks.ts"
import type { WebPageAgent } from "./components/surfaces.ts"
import type { MethodFailure, MethodParameters, MethodResult } from "./methods.ts"

export type EntryKind = "file" | "folder"

export interface ActionFailure {
  readonly text: string
  readonly retryable: boolean
}

// What a failed action shows in place: its message, with Retry when running it again can help.
export type ActionError = Pick<ErrorMessageProps, "message" | "onRetry">

export type ToolCallReading = { readonly item: ToolCallItem } | { readonly failure: ActionFailure }

// `none`: the session's harness takes no agent commands.
export type AgentCommandListing =
  | { readonly kind: "none" }
  | { readonly kind: "loading" }
  | { readonly kind: "listed"; readonly commands: ReadonlyArray<AgentCommand> }
  | { readonly kind: "failed"; readonly failure: ActionFailure }

// `text`: what the session's harness answers `/usage` with.
export type AccountUsageReading =
  | { readonly kind: "loading" }
  | { readonly kind: "read"; readonly text: string }
  | { readonly kind: "failed"; readonly failure: ActionFailure }

// `deleted`: the session's working folder no longer exists.
export type FolderListing =
  | { readonly kind: "listed"; readonly entries: ReadonlyArray<FolderEntry> }
  | { readonly kind: "deleted" }
  | { readonly kind: "failed"; readonly failure: ActionFailure }

export type FileListing =
  | {
      readonly kind: "listed"
      readonly paths: ReadonlyArray<string>
      readonly truncated: boolean
    }
  | { readonly kind: "deleted" }
  | { readonly kind: "failed"; readonly failure: ActionFailure }

export interface TextSearchFound {
  readonly files: ReadonlyArray<TextSearchFile>
  // Matches, which a line can hold several of.
  readonly count: number
  // The search stopped at its limit of matches.
  readonly limited: boolean
}

// `searching` keeps what the search before found, shown until this one answers.
// `invalid`: the regular expression does not compile, with git's reason.
export type TextSearchResult =
  | { readonly kind: "idle" }
  | { readonly kind: "searching"; readonly previous: TextSearchFound | null }
  | { readonly kind: "found"; readonly found: TextSearchFound }
  | { readonly kind: "invalid"; readonly reason: string }
  | { readonly kind: "deleted" }
  | { readonly kind: "failed"; readonly failure: ActionFailure }

// Where in a line a file opens selected: `start` and `end` count characters from its start.
export interface LineMatch {
  readonly line: number
  readonly start: number
  readonly end: number
}

export type OutsideListing =
  | {
      readonly kind: "listed"
      readonly folder: string
      readonly entries: ReadonlyArray<FolderEntry>
    }
  | { readonly kind: "failed"; readonly failure: ActionFailure }

// `deleted`: the session's working folder no longer exists. `repositories`: in a working folder of
// several repositories, their names, which each change's path starts with.
export type ChangeListing =
  | { readonly kind: "loading" }
  | {
      readonly kind: "listed"
      readonly changes: ReadonlyArray<Change>
      readonly repositories?: ReadonlyArray<string>
    }
  | { readonly kind: "not_repository" }
  | { readonly kind: "deleted" }
  | {
      readonly kind: "failed"
      readonly failure: ActionFailure
      readonly gitMessage: string | null
    }

// `automatic`: the base when the user picks none, with the URL of the pull request it comes from.
// `replaced`: the base that `base` stands in for.
type CommittedUnlisted =
  | { readonly kind: "no_origin" }
  | { readonly kind: "no_default_branch" }
  | { readonly kind: "no_merge_base" }

export interface CommittedListed {
  readonly kind: "listed"
  readonly base: string
  readonly automatic: { readonly base: string | null; readonly pullRequest?: string }
  readonly replaced?: { readonly base: string; readonly reason: "missing" | "unrelated" }
  readonly changes: ReadonlyArray<Change>
}

// One repository of a working folder of several that lists its commits, its paths starting with
// its name.
export interface CommittedRepository {
  readonly name: string
  readonly branch: string | null
  readonly listing: CommittedListed
}

export type CommittedChangeListing =
  | Exclude<ChangeListing, { kind: "listed" }>
  | (CommittedListed & { readonly repositories?: ReadonlyArray<CommittedRepository> })
  | CommittedUnlisted

export type ChangeKind = "working" | "committed"

export type ChangeListingOf<K extends ChangeKind> = K extends "committed"
  ? CommittedChangeListing
  : ChangeListing

export interface DiffOnScreen {
  readonly path: string
  readonly kind: ChangeKind
}

export interface DiscardFailure extends ActionFailure {
  readonly gitMessage: string | null
}

export interface DraftImage extends ImageData {
  readonly name: string
}

// `images` keeps every image pasted since the last send, so undoing a deleted marker brings its image back.
export interface Draft {
  readonly text: string
  readonly images: ReadonlyArray<DraftImage>
}

export interface SessionLocationLabel {
  readonly kind: "checkout" | "worktree" | "folder"
  readonly label: string
  // Null when there is none yet, or outside a git repository.
  readonly branch: string | null
  readonly deleted?: true
}

export interface TerminalSize {
  readonly cols: number
  readonly rows: number
}

// A contribution of a slot as `useContributions` lists it; drawing it goes through `<Slot only={id}>`.
export interface ContributionInfo {
  readonly id: string
  readonly pluginId: string
  readonly title: string | undefined
  readonly icon: IconName | undefined
  // Drawn inside its plugin's failure boundary; undefined when it has none.
  readonly badge: ReactNode
  readonly command: string | undefined
}

// The sidebar's `sidebar.panel` contribution on screen, which the sidebar's commands change.
export interface SidebarPanel {
  // Its contribution id, after `replaces`; null when no panel shows.
  readonly shown: string | null
  readonly show: (id: string) => void
  // True once a key asked to move the focus into the shown panel, until `takeFocusRequest` is called.
  readonly focusRequested: boolean
  readonly takeFocusRequest: () => void
}

// A creature from `seed` in `hue` (a field left out keeps the current one), the name's letter, the
// image in `file` or the one kept, or what the name gives back.
export type ProjectIconChange =
  | { readonly kind: "creature"; readonly seed?: number; readonly hue?: number }
  | { readonly kind: "letter"; readonly hue?: number }
  | { readonly kind: "image"; readonly file?: string }
  | { readonly kind: "reset" }

// An update of ivin the desktop app downloads (`ready` once it is downloaded); null when there is none.
export type AvailableUpdate = { readonly version: string; readonly ready: boolean } | null

export interface UiHost {
  readonly useSession: (sessionId: string) => Session | undefined
  // Every open project's sessions, project by project in their order, each newest activity first.
  readonly useSessions: () => ReadonlyArray<Session>
  // The session this one was created from, archived or not; undefined without one, or once it is deleted.
  readonly useParentSession: (sessionId: string) => Session | undefined
  // Puts an archived session back in the lists, or returns why it could not.
  readonly useRestoreSession: () => (session: Session) => Promise<string | null>
  readonly useProjects: () => OpenProjects
  // The session on screen: the selected project's selected tab; null while a `page` view's tab is selected.
  readonly useSelectedSessionId: () => string | null
  // The selected project's tabs, in tab bar order: its sessions' and its `page` views'.
  readonly useTabs: () => ReadonlyArray<Tab>
  // The selected project's tab groups, in tab bar order.
  readonly useTabGroups: () => ReadonlyArray<TabGroup>
  // The selected project's tabs and sessions: `loaded` once its tabs first arrive from the server,
  // `failed` while either feed is down, and `retry` restarts the one that failed.
  readonly useSessionListStatus: () => {
    readonly loaded: boolean
    readonly failed: boolean
    readonly retry: () => void
  }
  // Selects the session's project and its tab, opening one if it has none.
  readonly useOpenTab: () => (sessionId: string) => void
  // Moves a tab of the selected project before or after another of its tabs, into that tab's group or out of its own.
  readonly useMoveTab: () => (tab: Tab, target: Tab, placement: ReorderPlacement) => void
  // Drags the selected project's tabs, in and out of its groups, and its groups as a whole.
  readonly useTabsReorder: (options: TabsReorderOptions) => TabsReorder
  // The items of a tab's menu that put it in a group or take it out; a group they create is named in the Sessions list.
  readonly useTabGroupMenu: (tab: Tab) => ReadonlyArray<MenuItem>
  // The selected project's tabs selected together, the same in the tab bar and the Sessions list.
  readonly useTabSelection: () => TabSelection
  // Reorders a list by dragging its items along one axis, as the tab bar does.
  readonly useDragReorder: (options: DragReorderOptions) => {
    readonly item: (key: string) => ReorderItem
  }
  // The approval the session waits on: the last one still unanswered.
  readonly usePendingApproval: (sessionId: string) => ApprovalItem | undefined
  // The questions the session waits on: the last ones still unanswered.
  readonly usePendingQuestion: (sessionId: string) => QuestionItem | undefined
  // The main agent's context size and the session's tokens and cost, kept by the server; null until the session has any usage.
  readonly useUsage: (sessionId: string) => SessionUsage
  // The session's annotations of this kind, oldest first.
  readonly useAnnotations: (sessionId: string, kind: string) => ReadonlyArray<Annotation>
  // Removes an annotation of any namespace, or returns why it could not.
  readonly useRemoveAnnotation: () => (id: string) => Promise<ActionFailure | undefined>
  // Calls a method of any plugin by its full id; the result is typed by `PluginMethods`, not checked.
  // The function stays the same across renders, so an effect may list it in its dependencies.
  readonly useCallMethod: () => <K extends string>(
    id: K,
    ...args: MethodParameters<K>
  ) => Promise<{ readonly value: MethodResult<K> } | MethodFailure>
  readonly useAnswerApproval: (sessionId: string) => (answer: {
    readonly requestId: string
    readonly allow: boolean
    // The id of the choice picked on an approval a plugin asked for.
    readonly choice?: string
  }) => Promise<ActionFailure | undefined>
  readonly useAnswerQuestion: (
    sessionId: string,
  ) => (answer: {
    readonly requestId: string
    readonly answers: ReadonlyArray<QuestionAnswer> | null
  }) => Promise<ActionFailure | undefined>
  // `failure` is the last rename of the session that failed, until the next one.
  readonly useRenameSession: (session: Session) => {
    readonly rename: (title: string) => void
    readonly failure: ActionError | null
  }
  // Where the session works: its checkout, a worktree, or a folder outside git.
  readonly useSessionLocation: (session: Session) => SessionLocationLabel
  // The unsent message of the session's composer, kept across session switches.
  readonly useDraft: (
    sessionId: string,
  ) => readonly [Draft, (update: (current: Draft) => Draft) => void]
  // Puts a quote in the session's draft on its own line, where the caret was last, and the caret
  // below it. Its tile jumps back to the item, and lights `range` or the whole message.
  readonly useQuoteInDraft: () => (sessionId: string, quote: MessageQuote) => void
  // Sends the draft's text and the images its markers name; the first message also starts the
  // session in the working folder picked in its status line. A send that fails puts its draft
  // back and sets `failure`, even when the session is not on screen; each send reports its own.
  readonly useSendMessage: (sessionId: string) => {
    readonly send: (draft: Draft) => void
    readonly failure: ActionError | null
  }
  // Whether the first message of a child session asks its agent to tell the parent session when it
  // is done; true at first, kept across session switches. Null for any other session, and once sent,
  // unless the agent did not start.
  readonly useTellParent: (sessionId: string) => {
    readonly parentId: string
    readonly tellParent: boolean
    readonly setTellParent: (tellParent: boolean) => void
  } | null
  // The session's first message failure: the text that was not sent, and what the composer says about it.
  readonly useFirstMessageFailure: (
    sessionId: string,
  ) => { readonly message: string; readonly text: string } | null
  // Puts a message sent in any session of the project in the draft, with its images; `newer` past
  // the newest gives back the replaced draft. `recalling` until the user changes the recalled draft.
  readonly useRecallMessage: (sessionId: string) => {
    readonly recall: (direction: "older" | "newer") => void
    readonly recalling: boolean
    readonly failure: ActionError | null
  }
  // Puts the messages the agent never read, with their images, in the session's draft once.
  readonly useTakeUnreadMessages: (sessionId: string) => void
  readonly useInterruptSession: (sessionId: string) => () => void
  // Stops the turn so the agent reads the session's pending messages now.
  readonly useSendNow: (sessionId: string) => {
    readonly sendNow: () => void
    readonly failure: ActionError | null
  }
  readonly useWithdrawMessage: (sessionId: string) => {
    readonly withdraw: (messageId: string) => void
    readonly failure: ActionError | null
  }
  // The models, efforts and permission modes the session's harness offers; null until the server
  // answers, or while the harness's program is not installed.
  readonly useOfferedRunOptions: (sessionId: string) => HarnessRunOptions | null
  // Empty until the server answers.
  readonly useHarnesses: () => ReadonlyArray<HarnessChoice>
  readonly useSetHarness: (
    sessionId: string,
  ) => (harness: Session["harness"]) => Promise<ActionFailure | undefined>
  readonly useSetRunOptions: (
    sessionId: string,
  ) => (options: Partial<RunOptions>) => Promise<ActionFailure | undefined>
  // Runs `run` for the command while mounted and `enabled`, in place of its other handlers;
  // a function is asked each time the command runs, and false leaves the key to its default action.
  readonly useCommandHandler: (
    commandId: string,
    run: () => void,
    enabled?: boolean | (() => boolean),
  ) => void
  // `title` followed by the command's key, as a tooltip shows it: "Send (↵)".
  readonly useKeyHint: (title: string, commandId: string) => string
  // Runs a command of the window, the host's or a plugin's, as its key would.
  readonly useRunCommand: () => (commandId: string) => void
  // New child session, Archive and Delete for the session's menu, and the last archive or delete that failed.
  readonly useSessionActions: (session: Session) => {
    readonly items: ReadonlyArray<MenuItem>
    readonly failure: string | null
  }
  // Archive all and Delete all for these sessions, each asking once; failures show through `useSessionActions`.
  readonly useAllSessionsActions: (sessions: ReadonlyArray<Session>) => {
    readonly items: ReadonlyArray<MenuItem>
  }
  // Lists one level of a folder of the session's working folder; `path` is relative to it, "" for itself.
  // `folder`, here and in the hooks below, is an absolute path from `useBrowsableFolders`; the
  // working folder when absent.
  readonly useListFolder: () => (
    sessionId: string,
    path: string,
    folder?: string,
  ) => Promise<FolderListing>
  // Opens the plugin's view `"<plugin>/<view>"` for the session, or selects an equal one that is
  // open. Where it opens is the user's setting, then `options.placement`, then the manifest's default.
  readonly useOpenView: () => (
    sessionId: string,
    view: string,
    params: ViewParams,
    options?: { readonly placement?: ViewPlacement },
  ) => Promise<ActionFailure | undefined>
  // Creates an empty file or folder of the session's working folder; `path` as above.
  readonly useCreateEntry: () => (
    sessionId: string,
    path: string,
    kind: EntryKind,
    folder?: string,
  ) => Promise<ActionFailure | undefined>
  // Renames or moves a file or folder; refused when `to` exists.
  readonly useMoveEntry: () => (
    sessionId: string,
    from: string,
    to: string,
    folder?: string,
  ) => Promise<ActionFailure | undefined>
  // Copies a file or folder with what it holds; refused when `to` exists.
  readonly useCopyEntry: () => (
    sessionId: string,
    from: string,
    to: string,
    folder?: string,
  ) => Promise<ActionFailure | undefined>
  // Moves a file or folder to the system trash; null outside the desktop app.
  readonly useTrashEntry: () =>
    | ((sessionId: string, path: string, folder?: string) => Promise<ActionFailure | undefined>)
    | null
  // Shows a file or folder in the system's file manager, which `label` names ("Reveal in Finder");
  // null outside the desktop app.
  readonly useRevealEntry: () => {
    readonly label: string
    readonly reveal: (
      sessionId: string,
      path: string,
      folder?: string,
    ) => Promise<ActionFailure | undefined>
  } | null
  // Opens a file of the session's working folder, or of `folder`, as the `files/file` view, or selects it if open; `path` as above.
  // With `match`, the view scrolls to that part of the line and selects it.
  readonly useOpenFile: () => (
    sessionId: string,
    path: string,
    match?: LineMatch,
    folder?: string,
  ) => Promise<ActionFailure | undefined>
  // `refresh` keeps the list shown while the server is asked again.
  readonly useAgentCommands: (sessionId: string) => {
    readonly listing: AgentCommandListing
    readonly refresh: () => void
  }
  // Runs `/usage` in a process of the session's harness apart from its agent, while a component
  // uses it; `refresh` runs it again. Offer it only when `useAgentCommands` lists `usage`.
  readonly useAccountUsage: (sessionId: string) => {
    readonly reading: AccountUsageReading
    readonly refresh: () => void
  }
  // Every file of the session's working folder that git does not ignore; `paths` as above.
  readonly useListFiles: () => (sessionId: string, folder?: string) => Promise<FileListing>
  // Searched again after each change on disk; a new query stops the search still running.
  readonly useTextSearch: (
    sessionId: string,
    query: TextSearchQuery | null,
    folder?: string,
  ) => { readonly result: TextSearchResult; readonly retry: () => void }
  // One level of any folder, `path` relative to the session's project folder (`../`, `../sibling`).
  readonly useListOutsideFolder: () => (sessionId: string, path: string) => Promise<OutsideListing>
  // Runs `onChange` with the paths changed on disk while mounted; none when only git's state changed.
  readonly useFolderChanges: (
    sessionId: string,
    onChange: (paths: ReadonlyArray<string>) => void,
    folder?: string,
  ) => void
  // The changed files of the working folder, kept up to date with the disk. `failure` is why
  // `entries` is empty when git could not read them, else null; `retry` reads them again.
  readonly useGitStatus: (
    sessionId: string,
    folder?: string,
  ) => {
    readonly entries: ReadonlyArray<GitStatusEntry>
    readonly failure: ActionFailure | null
    readonly retry: () => void
  }
  // The path of the file the session's tab has selected beside its chat as a sub-view, or null;
  // null too when that file is of another folder than `folder`.
  readonly useFileOnScreen: (sessionId: string, folder?: string) => string | null
  // The checkouts and worktrees of the session's project that can be browsed; `folders` is null
  // while they load. The session's working folder is among them.
  readonly useBrowsableFolders: (sessionId: string) => {
    readonly folders: ReadonlyArray<BrowsableFolder> | null
    readonly failure: ActionFailure | null
    readonly retry: () => void
  }
  // The folder of the working folder that the user last asked to see in the file tree, as a
  // relative path; `request` changes with each ask, even for the same folder. Null before the first.
  readonly useFolderToReveal: (
    sessionId: string,
  ) => { readonly path: string; readonly request: number } | null
  // `working`: the uncommitted changes; `committed`: what the branch's commits changed since it
  // left origin's default branch. Kept up to date with the disk.
  readonly useChanges: <K extends ChangeKind>(
    sessionId: string,
    kind: K,
  ) => {
    readonly listing: ChangeListingOf<K>
    readonly retry: () => void
  }
  // Opens the diff of a file as the `changes/diff` view, or selects it if open.
  readonly useOpenDiff: () => (
    sessionId: string,
    path: string,
    kind: ChangeKind,
  ) => Promise<ActionFailure | undefined>
  // The diff the session's tab has selected beside its chat as a sub-view, or null.
  readonly useDiffOnScreen: (sessionId: string) => DiffOnScreen | null
  // Scrolls the session's transcript to the row that holds the item, loading the pages before it
  // first; the failure when the transcript does not show that item or could not load it. A later
  // jump in the same session replaces it, which is no failure.
  // `light` lights the whole message or a range of its text once the transcript is there.
  readonly useJumpToItem: () => (
    sessionId: string,
    itemId: string,
    options?: { readonly light?: "message" | TextRange },
  ) => Promise<ActionFailure | undefined>
  // Reads a shortened tool call with its whole output and input from the server.
  readonly useReadToolCall: () => (sessionId: string, itemId: string) => Promise<ToolCallReading>
  // A background task of the session, running or ended, or a subagent the turn waits for, whose
  // taskId is its call's toolCallId; undefined once the session no longer knows it.
  readonly useTask: (sessionId: string, taskId: string) => TaskItem | undefined
  // What to show for a call to an agent tool a plugin described with `ctx.agentTools.describe`; null for any other call.
  readonly useAgentToolLabel: (
    item: ToolCallItem,
  ) => { readonly icon: IconName; readonly label: string } | null
  // The session's items with these ids, read from the server when the transcript has not loaded
  // them; undefined while they are read, and an item the session no longer has is left out.
  readonly useTranscriptItems: (
    sessionId: string,
    itemIds: ReadonlyArray<string>,
  ) => ReadonlyArray<TranscriptItem> | undefined
  // Every message the session exchanged with the session `peerId`, whole and oldest first, whether
  // the transcript has loaded them or not; undefined while they are read.
  readonly useSessionConversation: (
    sessionId: string,
    peerId: string,
  ) => {
    readonly messages: ReadonlyArray<SessionMessage> | undefined
    readonly failure: ActionFailure | null
    readonly retry: () => void
  }
  // A command task's output so far, read again every second while it runs.
  readonly useTaskOutput: (sessionId: string, taskId: string) => string
  // The user's ~/.ivin/settings.json over the defaults, kept up to date with the file.
  readonly useSettings: () => Settings
  // Restores each file to its last commit, or deletes it when git does not track it or it is new.
  readonly useDiscardChanges: () => (
    sessionId: string,
    paths: ReadonlyArray<string>,
  ) => Promise<DiscardFailure | undefined>
  // The session's terminals in the order they were opened, kept up to date with the server.
  readonly useTerminals: (sessionId: string) => ReadonlyArray<Terminal>
  // One terminal of the session, so a component re-renders only when this one changes.
  readonly useTerminal: (sessionId: string, terminalId: string) => Terminal | undefined
  // Starts a shell in the session's working folder, or in `folder` inside it; `terminal` is where it
  // is, to open its view.
  readonly useOpenTerminal: () => (
    sessionId: string,
    folder?: string,
  ) => Promise<{ readonly terminal: Terminal } | { readonly failure: ActionFailure }>
  // Starts a new shell in an exited or failed terminal; `size` is the screen's, 80 by 24 when absent.
  readonly useRestartTerminal: () => (
    terminalId: string,
    size?: TerminalSize,
  ) => Promise<ActionFailure | undefined>
  // `null` gives the terminal back its foreground process's name.
  readonly useRenameTerminal: () => (
    terminalId: string,
    title: string | null,
  ) => Promise<ActionFailure | undefined>
  readonly useCloseTerminal: () => (terminalId: string) => Promise<ActionFailure | undefined>
  // The mini-apps of the project (none when null) and of `~/.ivin/apps/`, with their runs; undefined until the first list arrives.
  readonly useMiniApps: (projectPath: string | null) => MiniApps | undefined
  // The run of the mini-app from `folder` (its own folder when absent). While mounted and `enabled`
  // it holds the run and starts it: a `page` mini-app stops a few seconds after its last holder unmounts.
  // `run` is undefined until the server answers, and while not enabled; `failure` when it refuses.
  // A refused attach is tried again whenever `retryOn` changes.
  // `projectPath` is the project of the tab that holds a user mini-app; a project mini-app ignores it.
  readonly useMiniAppRun: (
    appId: string,
    folder?: string,
    enabled?: boolean,
    retryOn?: string,
    projectPath?: string,
  ) => MiniAppRunView
  // The run's output so far, kept up to date while mounted; empty when the run does not exist.
  readonly useMiniAppOutput: (appId: string, folder?: string, projectPath?: string) => string
  readonly useStartMiniApp: () => (
    appId: string,
    folder?: string,
    projectPath?: string,
  ) => Promise<ActionFailure | undefined>
  // Without `folder`, stops every run of the mini-app.
  readonly useStopMiniApp: () => (
    appId: string,
    folder?: string,
    projectPath?: string,
  ) => Promise<ActionFailure | undefined>
  readonly useRestartMiniApp: () => (
    appId: string,
    folder?: string,
    projectPath?: string,
  ) => Promise<ActionFailure | undefined>
  // Trusts the content `hash` names, the one the user was shown.
  readonly useTrustMiniApp: () => (
    appId: string,
    hash: string,
  ) => Promise<ActionFailure | undefined>
  // Turns on full trust for the project: its later changes to plugins and mini-apps run without a question.
  readonly useTrustProjectFully: () => (projectPath: string) => Promise<ActionFailure | undefined>
  // Runs the mini-app's `edit` command from the session's working folder, which this trusts for the run.
  readonly useStartMiniAppEdit: () => (
    appId: string,
    sessionId: string,
  ) => Promise<ActionFailure | undefined>
  // Opens the mini-app in a window of its own, or brings that window forward; the window holds the run
  // until it closes. Without `folder`, it shows the edit-mode run while there is one. Desktop app only.
  readonly useOpenMiniAppWindow: () => (
    appId: string,
    project: string | null,
    folder?: string,
  ) => ActionFailure | undefined
  readonly useCloseMiniAppWindow: () => (
    appId: string,
    project: string | null,
    folder?: string,
  ) => void
  // Keeps the page of the `WebPage` with this `pageKey` while the calling component is mounted, shown or not.
  readonly useKeepWebPage: (pageKey: string) => void
  // The agent on the page with this `pageKey`, from its first call there until its turn ends; null otherwise.
  readonly useWebPageAgent: (pageKey: string) => WebPageAgent | null
  // The slot's contributions that show, in order, after `replaces`; none while the plugin that
  // declares the slot is missing, off or failed.
  readonly useContributions: (slot: string) => ReadonlyArray<ContributionInfo>
  // Selects an open project, as the `project.select` command does.
  readonly useSelectProject: () => (projectPath: string) => void
  // Asks for a folder to open as a project, as the `project.open` command does.
  readonly useOpenFolder: () => () => void
  // Closes the project, asking first when its sessions have work running.
  readonly useCloseProject: () => (projectPath: string) => void
  readonly useSetProjectIcon: () => (
    projectPath: string,
    change: ProjectIconChange,
  ) => Promise<ActionFailure | undefined>
  // How many sessions of each open project wait on the user, by project path.
  readonly useWaitingCounts: () => Readonly<Record<string, number>>
  readonly useSidebarPanel: () => SidebarPanel
  // Shows the selected project's archived sessions in the sidebar, in place of its panels.
  readonly useShowArchivedSessions: () => () => void
  readonly useArchivedSessionsShown: () => boolean
  readonly useAvailableUpdate: () => AvailableUpdate
  // Closes a tab of the selected project, asking first as its close button does.
  readonly useCloseTab: () => (tab: Tab) => void
  readonly useSelectPageTab: () => (tab: PageTab) => void
  readonly components: HostComponents
}

export const HostContext = createContext<UiHost | null>(null)

export const useHost = (): UiHost => {
  const host = useContext(HostContext)
  if (host === null) throw new Error("A plugin hook ran outside of a UiHostProvider")
  return host
}
