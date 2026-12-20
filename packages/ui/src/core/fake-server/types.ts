import type { Layer, Schema } from "effect"
import type { ShellCommandNotOurs, ShellFoldersRefused, ShellInstall } from "@ivin/contracts/cli"
import type { ProjectDefaults } from "@ivin/contracts/harness"
import type { HarnessProgram } from "@ivin/contracts/server"
import type {
  EntryNotChanged,
  CommittedChangeList,
  ChangeList,
  FileDiff,
  BrowsableFolder,
  FileContent,
  FolderEntry,
  GitStatusEntry,
  TextSearchQuery,
} from "@ivin/contracts/file"
import type { UserKeybindings } from "@ivin/contracts/keybinding"
import type { ErrorReport } from "@ivin/contracts/log"
import type {
  PluginFailure,
  PluginStatus,
  PluginOnlyIn,
  ProjectPlugins,
  UserPlugin,
} from "@ivin/contracts/plugin"
import type {
  AgentCommand,
  Harness,
  RelaunchFailure,
  Session,
  SessionStatus,
  WaitingFor,
  WorkingFolderChoice,
  LocalChangesChoice,
} from "@ivin/contracts/session"
import type { UserSettings } from "@ivin/contracts/setting"
import type { TabSubViews } from "@ivin/contracts/tab"
import type { LanguageServerEvent, LanguageServerResolution } from "@ivin/contracts/language-server"
import type { MiniApps } from "@ivin/contracts/mini-app"
import type { Terminal } from "@ivin/contracts/terminal"
import type { ImageData, TranscriptItem, TranscriptItemChange } from "@ivin/contracts/transcript"
import type { Branch, CheckoutStatus, Worktree } from "@ivin/contracts/worktree"
import type { ServerClient } from "../server-client.ts"

type ListedCommittedChanges = Extract<CommittedChangeList, { kind: "listed" }>

// `automatic` left out is the listing's own base.
export type FakeCommittedChangeList =
  | Exclude<CommittedChangeList, { kind: "listed" }>
  | (Omit<ListedCommittedChanges, "automatic"> & Partial<Pick<ListedCommittedChanges, "automatic">>)

export interface FakeServer {
  readonly layer: Layer.Layer<ServerClient>
  readonly sessions: Map<string, Session>
  readonly errorReports: Array<ErrorReport>
  readonly userPlugins: Array<UserPlugin>
  readonly builtinPlugins: Array<UserPlugin>
  // Streams one more plugin to `plugin.list`, as the server does once its dependencies install.
  readonly addUserPlugin: (plugin: UserPlugin) => void
  readonly pluginFailures: Array<PluginFailure>
  readonly pluginStatuses: Array<PluginStatus>
  // What `plugin.projectPlugins` streams; `plugin.trust`, `setFullTrust` and `markChangesSeen` change it as the server would.
  readonly projectPlugins: Array<ProjectPlugins>
  // Streams `projectPlugins` again, as after a change to a project's plugin files.
  readonly publishProjectPlugins: () => void
  readonly pluginTrusts: Array<{ project: string; id: string; hash: string }>
  // Each `plugin.setEnabled` call, in order.
  readonly pluginSwitches: Array<{ id: string; enabled: boolean; project?: string }>
  // What `plugin.onlyIn` streams; `publishPluginsOnlyIn` streams it again after a change.
  readonly pluginsOnlyIn: Array<PluginOnlyIn>
  readonly publishPluginsOnlyIn: () => void
  // Adds an item to a transcript as the server would, and streams it to watchers.
  readonly pushItem: (item: TranscriptItem) => void
  // Streams any change (a delta, say) to watchers without storing it.
  readonly pushChange: (change: TranscriptItemChange) => void
  // Changes a session's status as the server would, and streams it to `session.watch`.
  readonly setStatus: (sessionId: string, status: SessionStatus, waitingFor?: WaitingFor) => void
  readonly setProviderSessionId: (sessionId: string, providerSessionId: string) => void
  // Marks the first turn after a change of run options as failed, as the server would.
  readonly failRelaunch: (sessionId: string, failure: RelaunchFailure) => void
  readonly seedItems: (sessionId: string, items: ReadonlyArray<TranscriptItem>) => void
  // The whole tool call `transcript.getToolCall` returns for a shortened item seeded by `seedItems`.
  readonly seedFullToolCall: (sessionId: string, item: TranscriptItem) => void
  // Stored images, as `transcript.getImageSpace` and `transcript.deleteImages` see them.
  readonly seedStoredImages: (
    images: ReadonlyArray<{ id: string; sessionId: string; bytes: number; sentAt: number }>,
  ) => void
  // What `session.listAgentCommands` returns for every session; null for a harness without them.
  agentCommands: ReadonlyArray<AgentCommand> | null
  // Makes `annotation.remove` fail with an error no contract names, as a lost connection does.
  annotationRemovalFails: boolean
  // What `transcript.attachFile` finds at a path: a file's size, or why it is refused; else unreadable.
  readonly attachableFiles: Map<string, number | "folder" | "size">
  // The commands `plugin.run` answers, as a server half registers them; any other is not found.
  readonly pluginCommands: Map<string, (args: Schema.Json) => Promise<Schema.Json | void>>
  // What `session.taskOutput` returns for a running command, by `<sessionId>/<taskId>`.
  readonly taskOutputs: Map<string, string>
  // `<sessionId>/<taskId>` of each task `session.stopTask` was called for.
  readonly stoppedTasks: string[]
  // Changes the tasks a session lists, as the server does when a task starts or ends.
  readonly setBackgroundTasks: (sessionId: string, tasks: Session["backgroundTasks"]) => void
  // Moves a session to another working folder, as the server does when the agent enters a worktree.
  readonly moveSession: (sessionId: string, workingFolder: string) => void
  // The agent takes the session's pending messages into its running turn, as steers.
  readonly readPendingMessages: (sessionId: string) => void
  readonly sentMessages: ReadonlyArray<{
    readonly text: string
    readonly images?: ReadonlyArray<ImageData> | undefined
    readonly workingFolder?: WorkingFolderChoice | undefined
  }>
  readonly pickedFolders: ReadonlyArray<WorkingFolderChoice>
  readonly markedSeen: ReadonlyArray<string>
  // What `worktree.list` returns, for every project.
  readonly worktrees: Array<Worktree>
  // The project checkout as `worktree.checkoutStatus` reports it; switching and pulling change it.
  readonly checkout: FakeCheckout
  readonly localChangesChoices: ReadonlyArray<LocalChangesChoice | "stash before pull">
  // What `worktree.listBranches` returns: the local ones at once, the remote ones once fetched.
  readonly branches: Array<Branch>
  // Makes the next fetch of origin wait until `release` is called, or fail.
  readonly holdNextFetch: () => { readonly release: () => void; readonly fail: () => void }
  // Makes every pickBranch fail as git would, with this message; null picks again.
  readonly failCheckoutWith: (gitMessage: string | null) => void
  // Makes `worktree.list` and `worktree.listBranches` fail with git's output, until null.
  readonly failListingWith: (gitMessage: string | null) => void
  // Makes every sendMessage fail as git would, storing this message; null sends again.
  readonly failWorktreeWith: (gitMessage: string | null) => void
  // Makes the next sendMessage wait until `release` is called, or fail.
  readonly holdNextSend: () => { readonly release: () => void; readonly fail: () => void }
  // Makes the next tab.reorder wait until `release` is called, or fail.
  readonly holdNextReorder: () => { readonly release: () => void; readonly fail: () => void }
  // Folders `project.open` refuses until a call carries the user's trust.
  readonly untrustedProjects: Set<string>
  // The untrusted folders `project.open` reports for a workspace file in `untrustedProjects`.
  readonly workspaceFolders: Map<string, ReadonlyArray<string>>
  // Opens a project, or a session's tab, as the server would.
  readonly openProject: (path: string) => void
  readonly openTab: (sessionId: string) => void
  // Makes the next tab.list wait until `release` is called.
  readonly holdNextTabList: () => { readonly release: () => void }
  readonly tabOrder: (projectPath: string) => ReadonlyArray<string>
  // Streams the user's keybindings to `keybinding.watch`, as after a change to the file.
  readonly setUserKeybindings: (state: UserKeybindings) => void
  // Each query `file.searchText` was asked, in order.
  readonly textSearches: ReadonlyArray<TextSearchQuery>
  // Makes the next call of this RPC die, as a lost connection would; a `watch` RPC streams the death.
  readonly failNextCall: (rpc: string) => void
  // Makes every call of this RPC die, until `recoverCalls`: a feed that rebuilds fails again.
  readonly failCalls: (rpc: string) => void
  readonly recoverCalls: (rpc: string) => void
  // Makes listing the sessions of this project fail, until `recoverSessionsOf`.
  readonly failSessionsOf: (projectPath: string) => void
  readonly recoverSessionsOf: (projectPath: string) => void
  readonly callsOf: (rpc: string) => number
  // Makes the next call of this RPC wait until `release` is called, or die as `failNextCall`.
  readonly holdNextCall: (rpc: string) => {
    readonly release: () => void
    readonly fail: () => void
  }
  // What `file.listFolder` and `file.listOutsideFolder` list, by absolute folder path; a session whose working folder is
  // missing here has had it deleted.
  readonly folders: Map<string, ReadonlyArray<FolderEntry>>
  readonly listedFolders: ReadonlyArray<string>
  // What `file.gitStatus` returns, by working folder.
  readonly gitStatus: Map<string, ReadonlyArray<GitStatusEntry>>
  // What `file.listChanges` returns, by working folder; a `gitMessage` makes it fail as git would.
  // None listed when missing here.
  readonly changes: Map<string, ChangeList | { readonly gitMessage: string }>
  // What `file.readDiff` returns, by absolute path; `unchanged` when missing here.
  readonly diffs: Map<string, FileDiff>
  // What `file.listCommittedChanges` returns, by working folder, or by working folder, a line
  // break and the base asked for (`<repository>=<base>` for `bases`, joined by commas); a
  // `gitMessage` makes it fail. None listed when missing here.
  readonly committedChanges: Map<string, FakeCommittedChangeList | { readonly gitMessage: string }>
  // What `file.listBaseBranches` returns.
  readonly baseBranches: { origin: ReadonlyArray<string>; local: ReadonlyArray<string> }
  // What `file.readCommittedDiff` returns, by absolute path; `unchanged` when missing here.
  readonly committedDiffs: Map<string, FileDiff>
  // `file.discardChanges` fails with this git message when given one of these absolute paths;
  // otherwise it drops the paths from `changes` and streams them to `file.watch`.
  readonly discardFailures: Map<string, string>
  // `file.listFiles` lists the files of `folders` that git does not ignore; this many times so far.
  readonly fileListings: () => number
  // Streams paths changed on disk to `file.watch` for that working folder; change `folders` first.
  readonly changeOnDisk: (workingFolder: string, paths: ReadonlyArray<string>) => void
  // What `file.readFile` and `file.readOutsideFile` read, by absolute path; a path missing here has
  // no file. A text's version is the text itself.
  readonly files: Map<string, FakeFile>
  // Makes the writes of `file.writeFile` fail as a file that cannot be written.
  unwritable: boolean
  // What `file.listBrowsableFolders` lists; null lists the session's working folder alone.
  browsableFolders: ReadonlyArray<BrowsableFolder> | null
  // Each `file.createFile`, `file.createFolder`, `file.moveEntry` and `file.copyEntry` call, in order. They
  // change `folders` and stream the paths to `file.watch`.
  readonly entryCalls: ReadonlyArray<{
    readonly rpc: string
    readonly paths: ReadonlyArray<string>
  }>
  // Makes those calls fail with this reason.
  entryFailure: EntryNotChanged["reason"] | null
  // Makes `file.listFiles` say the working folder holds more files than it lists.
  truncatedListing: boolean
  // Makes the next file.readFile wait until `release` is called.
  readonly holdNextRead: () => { readonly release: () => void }
  // Each session's sub-views, as `tab.listSubViews` returns them.
  readonly subViews: Map<string, TabSubViews>
  // Streams the user's settings to `setting.watch`, as after a change to the file.
  readonly setUserSettings: (state: UserSettings) => void
  readonly userSettings: () => UserSettings["settings"]
  // By project path, as `project.setDefaults` saved them.
  readonly projectDefaults: ReadonlyMap<string, ProjectDefaults>
  readonly shell: FakeShell
  readonly onboarding: FakeOnboarding
  // What `server.listHarnesses` finds for a harness, in place of what its `runOptions` imply.
  readonly programs: Map<Harness, HarnessProgram | null>
  readonly terminals: FakeTerminals
  readonly miniApps: FakeMiniApps
  readonly languageServer: FakeLanguageServer
}

export interface FakeLanguageServer {
  // What `languageServer.resolve` answers, by path; `none` when missing here.
  readonly resolutions: Map<string, LanguageServerResolution>
  // Streams an event to the `languageServer.messages` calls running now; a message is kept for the
  // next call when none runs.
  readonly emit: (event: LanguageServerEvent) => void
  onSend: ((data: string) => void) | null
  // Makes `languageServer.messages` fail as a server the process no longer knows.
  unknown: boolean
  readonly sent: Array<string>
  readonly shows: Array<{ readonly viewId: string; readonly shown: boolean }>
}

export interface FakeTerminals {
  // What `terminal.watch` streams for a session, in the order opened.
  readonly list: (sessionId: string) => ReadonlyArray<Terminal>
  // Opens a running terminal for the session, as `terminal.open` does, and streams it.
  readonly add: (
    sessionId: string,
    change?: Partial<Omit<Terminal, "id" | "sessionId">>,
  ) => Terminal
  // Changes a terminal as the server does (its process, its state) and streams it.
  readonly update: (terminalId: string, change: Partial<Omit<Terminal, "id">>) => void
  // Streams output to the terminal's watchers and keeps it for the next one's snapshot.
  readonly output: (terminalId: string, data: string) => void
  // Closes a terminal on the server's side, as a move of the session to another folder does.
  readonly remove: (terminalId: string) => void
  readonly written: Array<{ readonly terminalId: string; readonly data: string }>
  readonly sizes: Array<{
    readonly terminalId: string
    readonly cols: number
    readonly rows: number
  }>
  readonly renames: Array<{ readonly terminalId: string; readonly title: string | null }>
  readonly closed: Array<string>
  readonly restarted: Array<string>
  // Makes `terminal.open` fail with this tag, until null.
  failOpenWith: "WorkingFolderDeleted" | "ProjectNotTrusted" | null
}

export interface FakeMiniApps {
  // What `miniApp.watch` streams; setting it streams the change.
  set: (listing: MiniApps) => void
  // What `miniApp.attach` holds now, by "<appId>\0<folder>\0<projectPath>"; a user mini-app's by the project its run acts in.
  readonly held: Map<string, number>
  // Streams output to the run's watchers and keeps it for the next one's snapshot.
  readonly output: (appId: string, data: string, folder?: string, projectPath?: string) => void
  readonly calls: Array<{
    readonly call: "start" | "stop" | "restart" | "trust" | "startEdit"
    readonly appId: string
    readonly folder?: string
    readonly hash?: string
    readonly sessionId?: string
  }>
}

export type FakeFile =
  | { readonly kind: "text"; readonly text: string }
  | Exclude<FileContent, { kind: "text" }>
  | "unreadable"

export interface FakeOnboarding {
  // What `onboarding.get` answers; false by default, so a test sees the app as after its first launch.
  due: boolean
  finishCalls: number
}

export interface FakeShell {
  // What `cli.getShellInstall` returns.
  installed: ShellInstall | null
  // What the next `cli.installInShell` does: install there, or fail with this error.
  nextInstall: ShellInstall | ShellFoldersRefused | ShellCommandNotOurs
}

export interface FakeCheckout extends CheckoutStatus {
  dirty: boolean
  // Git's refusal for the next pull while the checkout is dirty; null pulls.
  pullRefusal: string | null
}
