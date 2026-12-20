import { DateTime, Effect, Layer, PubSub, type Schema, Stream } from "effect"
import { RpcClient, RpcServer } from "effect/rpc"
import { PluginFetchFailed } from "@ivin/contracts/plugin-fetch"
import { Rpcs } from "@ivin/contracts/rpcs"
import { layerClientProtocolMessagePort } from "@ivin/state/rpc-client-protocol"
import { layerProtocolMessagePort } from "@ivin/state/rpc-server-protocol"
import {
  type Annotation,
  type AnnotationChange,
  AnnotationNotFound,
  annotationKinds,
  type AnnotationTarget,
} from "@ivin/contracts/annotation"
import {
  type ReviewComment,
  type ReviewCommentChange,
  ReviewCommentNotFound,
} from "@ivin/contracts/review-comment"
import type { ShellCommandNotOurs, ShellFoldersRefused, ShellInstall } from "@ivin/contracts/cli"
import { noProjectDefaults, type ProjectDefaults } from "@ivin/contracts/harness"
import type { HarnessProgram } from "@ivin/contracts/server"
import {
  EntryNotChanged,
  FileChangedOnDisk,
  FileNotRead,
  GitFailed,
  type CommittedChangeList,
  type ChangeList,
  type FileDiff,
  FileNotWritten,
  FolderNotListed,
  type BrowsableFolder,
  type FileContent,
  type FileListed,
  type FileListUnchanged,
  type ExistingPath,
  type FolderChange,
  type FolderEntry,
  type GitStatusEntry,
  InvalidSearchPattern,
  type TextSearchFile,
  type TextSearchProgress,
  type TextSearchQuery,
} from "@ivin/contracts/file"
import {
  type Keybinding,
  type KeybindingEdit,
  KeybindingsFileInvalid,
  type UserKeybindings,
} from "@ivin/contracts/keybinding"
import type { ErrorReport } from "@ivin/contracts/log"
import {
  CommandNotFound,
  PluginContentChanged,
  PluginNotFound,
  type PluginFailure,
  type PluginStatus,
  type PluginOnlyIn,
  type ProjectPlugins,
  type UserPlugin,
} from "@ivin/contracts/plugin"
import type { OpenProjects, Project, ProjectIcon, ProjectIconChange } from "@ivin/contracts/project"
import type {
  AgentCommand,
  Harness,
  HarnessRunOptions,
  RelaunchFailure,
  RunOptions,
  Session,
  SessionChange,
  SessionStatus,
  WaitingFor,
  WorkingFolderChoice,
} from "@ivin/contracts/session"
import {
  defaultSettings,
  SettingPathUnknown,
  SettingsFileInvalid,
  type UserSettings,
} from "@ivin/contracts/setting"
import {
  pageTabKey,
  tabKey,
  type ProjectTabs,
  type SubView,
  type Tab,
  type TabSubViews,
} from "@ivin/contracts/tab"
import {
  type LanguageServerEvent,
  LanguageServerNotFound,
  type LanguageServerResolution,
} from "@ivin/contracts/language-server"
import {
  MiniAppNotFound,
  MiniAppNotTrusted,
  type MiniAppOutput,
  type MiniApps,
  type MiniAppRun,
} from "@ivin/contracts/mini-app"
import { TerminalNotFound, type Terminal, type TerminalOutput } from "@ivin/contracts/terminal"
import {
  AttachedFileRefused,
  TranscriptItemNotFound,
  type ImageData,
  type QuestionAnswer,
  type TranscriptItem,
  type TranscriptItemChange,
  type RunOption,
} from "@ivin/contracts/transcript"
import {
  type Branch,
  type CheckoutStatus,
  type Worktree,
  WorktreeGitFailed,
} from "@ivin/contracts/worktree"
import { ProjectNotFound, ProjectNotOpen, ProjectNotTrusted } from "@ivin/contracts/project"
import {
  CheckoutHasLocalChanges,
  CheckoutRefused,
  GitRefused,
  type LocalChangesChoice,
  SessionNotFound,
  HarnessNotInstalled,
  SessionAlreadyStarted,
  WorkingFolderDeleted,
  WorktreeNotCreated,
} from "@ivin/contracts/session"
import {
  noSubViews,
  withFullWidth,
  withSessionTabSelected,
  withSubViewClosed,
  withSubViewOpen,
  withSubViewsReordered,
} from "../modules/tab/rules/sub-views.ts"
import { isSubagentStep } from "../modules/transcript/rules/turns.ts"
import { messageMarks } from "../modules/transcript/rules/message-marks.ts"
import { ServerClient } from "./server-client.ts"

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

type AttachedRuns = Stream.Stream<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted>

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

const offer = (value: string, name: string, description: string | null = null) => ({
  value,
  name,
  description,
})
const ALL_EFFORTS = ["low", "medium", "high", "xhigh"]

export const fakeRunOptions: HarnessRunOptions = {
  model: {
    values: [
      {
        ...offer("sonnet", "Sonnet 5.5", "For everyday tasks"),
        efforts: ALL_EFFORTS,
        older: false,
      },
      { ...offer("opus", "Opus 5.5"), efforts: ALL_EFFORTS, older: false },
      { ...offer("haiku", "Haiku 5.5"), efforts: ALL_EFFORTS, older: false },
      { ...offer("claude-opus-4-6", "Opus 4.6"), efforts: ["low", "medium", "high"], older: true },
      { ...offer("claude-haiku-4-5", "Haiku 4.5"), efforts: [], older: true },
    ],
    default: "sonnet",
  },
  effort: {
    values: [
      offer("low", "Low"),
      offer("medium", "Medium"),
      offer("high", "High"),
      offer("xhigh", "Extra high"),
    ],
    default: "high",
  },
  permissionMode: {
    values: [
      offer("manual", "Manual", "Asks before edits and commands"),
      offer("acceptEdits", "Accept edits", "Edits files without asking"),
      offer("plan", "Plan", "Reads and plans, changes nothing"),
    ],
    default: "manual",
  },
}

const fakeNameOf = (option: RunOption, value: string) =>
  fakeRunOptions[option].values.find((offered) => offered.value === value)?.name ?? value

export const makeFakeServer = (
  options: {
    readonly project?: Pick<Project, "path" | "name" | "lastOpenedAt"> &
      Partial<Pick<Project, "folders" | "workspace">>
    readonly harness?: Harness
    readonly runOptions?: HarnessRunOptions
    // Other harnesses the server runs, after `harness`; a null `runOptions` is one not installed.
    readonly otherHarnesses?: ReadonlyArray<{
      readonly id: Harness
      readonly runOptions: HarnessRunOptions | null
    }>
  } = {},
): FakeServer => {
  const harness = options.harness ?? "claude"
  const runOptions = options.runOptions ?? fakeRunOptions
  const harnesses = [{ id: harness, runOptions }, ...(options.otherHarnesses ?? [])]
  const projectDefaults = new Map<string, ProjectDefaults>()
  const programs = new Map<Harness, HarnessProgram | null>()
  let projects: Array<Project> = options.project
    ? [{ folders: [options.project.path], workspace: false, ...options.project }]
    : []
  let selectedPath: string | null = options.project?.path ?? null
  let tabs: Array<Tab> = []
  // The selected tab's `tabKey` per project.
  const selectedTab = new Map<string, string | null>()
  const sessions = new Map<string, Session>()
  const transcripts = new Map<string, Array<TranscriptItem>>()
  const taskOutputs = new Map<string, string>()
  const stoppedTasks: string[] = []
  const pubsub = Effect.runSync(PubSub.unbounded<TranscriptItemChange>())
  const sessionChanges = Effect.runSync(PubSub.unbounded<SessionChange>())
  const annotations = new Map<string, Annotation>()
  const pluginCommands = new Map<string, (args: Schema.Json) => Promise<Schema.Json | void>>()
  const annotationChanges = Effect.runSync(PubSub.unbounded<AnnotationChange>())
  const reviewComments = new Map<string, ReviewComment>()
  const reviewCommentChanges = Effect.runSync(PubSub.unbounded<ReviewCommentChange>())
  let userKeybindings: UserKeybindings = { keybindings: [], problem: null }
  const keybindingChanges = Effect.runSync(PubSub.unbounded<UserKeybindings>())
  let userSettings: UserSettings = { settings: defaultSettings, problem: null }
  const settingChanges = Effect.runSync(PubSub.unbounded<UserSettings>())
  const onboarding: FakeOnboarding = {
    due: false,
    finishCalls: 0,
  }
  const shell: FakeShell = {
    installed: null,
    nextInstall: { folder: "/usr/local/bin", path: "/usr/local/bin/ivin", onPath: true },
  }
  let clock = 1_000
  let nextId = 1
  let hold: { readonly wait: Promise<boolean> } | null = null
  let holdReorder: { readonly wait: Promise<boolean> } | null = null
  let holdTabList: Promise<void> | null = null
  const errorReports: Array<ErrorReport> = []
  const userPlugins: Array<UserPlugin> = []
  const builtinPlugins: Array<UserPlugin> = []
  const laterPlugins = Effect.runSync(PubSub.unbounded<UserPlugin>())
  const pluginFailures: Array<PluginFailure> = []
  const pluginStatuses: Array<PluginStatus> = []
  const projectPlugins: Array<ProjectPlugins> = []
  const projectPluginChanges = Effect.runSync(PubSub.unbounded<ReadonlyArray<ProjectPlugins>>())
  const publishProjectPlugins = () =>
    Effect.runSync(PubSub.publish(projectPluginChanges, [...projectPlugins]))
  const changeProject = (project: string, change: (state: ProjectPlugins) => ProjectPlugins) => {
    const at = projectPlugins.findIndex((state) => state.project === project)
    if (at !== -1) projectPlugins[at] = change(projectPlugins[at]!)
    publishProjectPlugins()
  }
  const pluginTrusts: Array<{ project: string; id: string; hash: string }> = []
  const pluginsOnlyIn: Array<PluginOnlyIn> = []
  const pluginsOnlyInChanges = Effect.runSync(PubSub.unbounded<ReadonlyArray<PluginOnlyIn>>())
  const publishPluginsOnlyIn = () =>
    Effect.runSync(PubSub.publish(pluginsOnlyInChanges, [...pluginsOnlyIn]))
  const pluginSwitches: Array<{ id: string; enabled: boolean; project?: string }> = []
  const folders = new Map<string, ReadonlyArray<FolderEntry>>()
  const gitStatus = new Map<string, ReadonlyArray<GitStatusEntry>>()
  const changes = new Map<string, ChangeList | { readonly gitMessage: string }>()
  const diffs = new Map<string, FileDiff>()
  const committedChanges = new Map<
    string,
    FakeCommittedChangeList | { readonly gitMessage: string }
  >()
  const baseBranches: FakeServer["baseBranches"] = { origin: ["main"], local: ["main"] }
  const committedDiffs = new Map<string, FileDiff>()
  const discardFailures = new Map<string, string>()
  let fileListings = 0
  let diskChangeCount = 0
  const diskChanges = Effect.runSync(
    PubSub.unbounded<{ readonly workingFolder: string; readonly change: FolderChange }>(),
  )
  const filesUnder = (folder: string, prefix: string): Array<string> =>
    (folders.get(folder) ?? [])
      .filter((entry) => !entry.ignored)
      .flatMap((entry) =>
        entry.kind === "file"
          ? [prefix + entry.name]
          : filesUnder(`${folder}/${entry.name}`, `${prefix}${entry.name}/`),
      )
  const listedFolders: Array<string> = []
  const textSearches: Array<TextSearchQuery> = []
  const entryCalls: Array<{ rpc: string; paths: ReadonlyArray<string> }> = []
  const byFolderThenName = (a: FolderEntry, b: FolderEntry) =>
    a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "folder" ? -1 : 1
  const splitPath = (path: string) => {
    const at = path.lastIndexOf("/")
    return { parent: at < 0 ? "" : path.slice(0, at), name: path.slice(at + 1) }
  }
  // As the server: "" is the working folder.
  const rootOf = (session: Session, folder: string | undefined) =>
    folder === undefined || folder === "" ? session.workingFolder : folder
  const absoluteIn = (workingFolder: string, path: string) =>
    path === "" ? workingFolder : `${workingFolder}/${path}`
  // Applies one entry call to `folders`, refusing what the server would.
  const changeEntry = (
    rpc: string,
    sessionId: string,
    folder: string | undefined,
    paths: ReadonlyArray<string>,
    apply: (workingFolder: string) => void,
  ): Effect.Effect<void, SessionNotFound | EntryNotChanged> =>
    Effect.suspend((): Effect.Effect<void, SessionNotFound | EntryNotChanged> => {
      entryCalls.push({ rpc, paths })
      const session = sessions.get(sessionId)
      if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
      const target = paths.at(-1) as string
      const fail = (reason: EntryNotChanged["reason"]) =>
        Effect.fail(new EntryNotChanged({ sessionId, path: target, reason }))
      if (fake.entryFailure !== null) return fail(fake.entryFailure)
      const { parent, name } = splitPath(target)
      const siblings = folders.get(absoluteIn(rootOf(session, folder), parent))
      if (siblings === undefined) return fail("missing")
      if (siblings.some((entry) => entry.name === name)) return fail("exists")
      apply(rootOf(session, folder))
      Effect.runSync(
        PubSub.publish(diskChanges, {
          workingFolder: rootOf(session, folder),
          change: { paths },
        }),
      )
      return Effect.void
    })
  const addEntry = (workingFolder: string, path: string, entry: FolderEntry) => {
    const at = absoluteIn(workingFolder, splitPath(path).parent)
    folders.set(at, [...(folders.get(at) ?? []), entry].sort(byFolderThenName))
  }
  const removeEntry = (workingFolder: string, path: string) => {
    const { parent, name } = splitPath(path)
    const at = absoluteIn(workingFolder, parent)
    folders.set(
      at,
      (folders.get(at) ?? []).filter((entry) => entry.name !== name),
    )
  }
  const entryAt = (workingFolder: string, path: string) => {
    const { parent, name } = splitPath(path)
    return folders.get(absoluteIn(workingFolder, parent))?.find((entry) => entry.name === name)
  }
  // Copies the folder listings under `from` to `to`; `move` drops the old ones.
  const carryFolders = (workingFolder: string, from: string, to: string, move: boolean) => {
    const source = absoluteIn(workingFolder, from)
    // A copy, as the loop changes the map.
    for (const [key, entries] of Array.from(folders)) {
      if (key !== source && !key.startsWith(`${source}/`)) continue
      folders.set(`${absoluteIn(workingFolder, to)}${key.slice(source.length)}`, entries)
      if (move) folders.delete(key)
    }
  }
  const files = new Map<string, FakeFile>()
  let holdRead: Promise<void> | null = null
  // Mirrors the server's SCROLLBACK_LIMIT in terminals.ts.
  const FAKE_SCROLLBACK_LIMIT = 2 * 1024 * 1024
  const terminalList = new Map<string, Terminal>()
  const terminalScreens = new Map<string, string>()
  const terminalChanges = Effect.runSync(PubSub.unbounded<string>())
  const terminalOutputs = Effect.runSync(PubSub.unbounded<{ id: string; event: TerminalOutput }>())
  const emitOutput = (id: string, event: TerminalOutput) =>
    Effect.runSync(PubSub.publish(terminalOutputs, { id, event }))
  const languageEvents = Effect.runSync(PubSub.unbounded<LanguageServerEvent>())
  let languageListeners = 0
  const unheardMessages: Array<LanguageServerEvent> = []
  const languageServer: FakeLanguageServer = {
    resolutions: new Map(),
    emit: (event) => {
      if (languageListeners === 0 && event._tag === "message") unheardMessages.push(event)
      else void Effect.runSync(PubSub.publish(languageEvents, event))
    },
    onSend: null,
    unknown: false,
    sent: [],
    shows: [],
  }
  const terminals: FakeTerminals = {
    list: (sessionId) => [...terminalList.values()].filter((t) => t.sessionId === sessionId),
    add: (sessionId, change) => {
      const session = sessions.get(sessionId)
      const terminal: Terminal = {
        id: `t${nextId++}`,
        sessionId,
        projectPath: session?.projectPath ?? "",
        folder: session?.workingFolder ?? "",
        title: "zsh",
        renamed: false,
        busy: false,
        state: { _tag: "running" },
        ...change,
      }
      terminalList.set(terminal.id, terminal)
      Effect.runSync(PubSub.publish(terminalChanges, sessionId))
      return terminal
    },
    update: (terminalId, change) => {
      const current = terminalList.get(terminalId)
      if (current === undefined) return
      terminalList.set(terminalId, { ...current, ...change })
      Effect.runSync(PubSub.publish(terminalChanges, current.sessionId))
    },
    output: (terminalId, data) => {
      const screen = (terminalScreens.get(terminalId) ?? "") + data
      terminalScreens.set(terminalId, screen.slice(-FAKE_SCROLLBACK_LIMIT))
      emitOutput(terminalId, { _tag: "data", data })
    },
    remove: (terminalId) => {
      const current = terminalList.get(terminalId)
      terminalList.delete(terminalId)
      if (current) Effect.runSync(PubSub.publish(terminalChanges, current.sessionId))
    },
    written: [],
    sizes: [],
    renames: [],
    closed: [],
    restarted: [],
    failOpenWith: null,
  }
  let miniAppListing: MiniApps = { apps: [], invalid: [] }
  const miniAppChanges = Effect.runSync(PubSub.unbounded<void>())
  const miniAppOutputs = new Map<string, string>()
  const miniAppOutputEvents = Effect.runSync(
    PubSub.unbounded<{ key: string; event: MiniAppOutput }>(),
  )
  const miniAppKey = (appId: string, folder: string | undefined, projectPath?: string) =>
    `${appId}\0${folder ?? ""}\0${projectPath ?? ""}`
  // As the server: the run acting in `projectPath`, else the one acting in no project.
  const miniAppRunOf = (
    appId: string,
    folder: string | undefined,
    projectPath?: string,
  ): MiniAppRun | undefined => {
    const runs =
      miniAppListing.apps
        .find((app) => app.id === appId)
        ?.runs.filter((run) => folder === undefined || run.folder === folder) ?? []
    return (
      runs.find((run) => projectPath !== undefined && run.projectPath === projectPath) ??
      runs.find((run) => run.projectPath === null) ??
      runs[0]
    )
  }
  const miniApps: FakeMiniApps = {
    set: (listing) => {
      miniAppListing = listing
      Effect.runSync(PubSub.publish(miniAppChanges, undefined))
    },
    held: new Map(),
    output: (appId, data, folder, projectPath) => {
      const key = miniAppKey(appId, folder, projectPath)
      miniAppOutputs.set(key, (miniAppOutputs.get(key) ?? "") + data)
      const event: MiniAppOutput = { _tag: "data", data }
      Effect.runSync(PubSub.publish(miniAppOutputEvents, { key, event }))
    },
    calls: [],
  }
  const subViews = new Map<string, TabSubViews>()
  const subViewsOf = (sessionId: string): TabSubViews =>
    subViews.get(sessionId) ?? noSubViews(sessionId)
  const withSession = <A>(sessionId: string, run: () => A) =>
    Effect.suspend(() =>
      sessions.has(sessionId)
        ? Effect.succeed(run())
        : Effect.fail(new SessionNotFound({ sessionId })),
    )
  const storedImages = new Map<
    string,
    { id: string; sessionId: string; bytes: number; sentAt: number; deleted: boolean }
  >()
  interface ImageSelection {
    readonly olderThanDays?: number | undefined
    readonly inactiveSessions?: boolean | undefined
  }
  const selectedImages = ({ olderThanDays, inactiveSessions }: ImageSelection) =>
    [...storedImages.values()].filter(
      (image) =>
        !image.deleted &&
        (olderThanDays === undefined || image.sentAt < Date.now() - olderThanDays * 86_400_000) &&
        (inactiveSessions !== true || !tabs.some((tab) => tabKey(tab) === image.sessionId)),
    )
  const attachableFiles = new Map<string, number | "folder" | "size">()
  const spaceOf = (images: ReadonlyArray<{ bytes: number }>) => ({
    images: images.length,
    files: 0,
    bytes: images.reduce((sum, image) => sum + image.bytes, 0),
  })
  const failing = new Set<string>()
  const failingUntilRecovered = new Set<string>()
  const failingSessionsFor = new Set<string>()
  const untrustedProjects = new Set<string>()
  const workspaceFolders = new Map<string, ReadonlyArray<string>>()
  const holding = new Map<string, Promise<boolean>>()
  const sentMessages: Array<FakeServer["sentMessages"][number]> = []
  const markedSeen: string[] = []
  const pickedFolders: Array<WorkingFolderChoice> = []
  let worktreeFailure: string | null = null
  let listingFailure: string | null = null
  const worktrees: Array<Worktree> = []
  const checkout: FakeCheckout = {
    branch: "main",
    defaultBranch: "main",
    defaultBranchInWorktree: false,
    behind: 0,
    dirty: false,
    pullRefusal: null,
  }
  const localChangesChoices: Array<LocalChangesChoice | "stash before pull"> = []
  const checkoutStatus = (): CheckoutStatus => ({
    branch: checkout.branch,
    defaultBranch: checkout.defaultBranch,
    defaultBranchInWorktree: checkout.defaultBranchInWorktree,
    behind: checkout.behind,
  })
  const branches: Array<Branch> = []
  let holdFetch: Promise<boolean> | null = null
  let checkoutFailure: string | null = null

  const openProjects = (): OpenProjects => ({ projects: [...projects], selectedPath })
  const tabsOf = (projectPath: string) => tabs.filter((tab) => tab.projectPath === projectPath)
  const projectTabs = (projectPath: string): ProjectTabs => {
    const bar = tabsOf(projectPath)
    const selected = bar.find((tab) => tabKey(tab) === selectedTab.get(projectPath))
    return {
      projectPath,
      tabs: bar,
      selectedSessionId: selected?.kind === "session" ? selected.sessionId : null,
      selectedPage: selected?.kind === "page" ? selected.page : null,
    }
  }
  const removeTabOf = (projectPath: string, key: string) => {
    const index = tabsOf(projectPath).findIndex((tab) => tabKey(tab) === key)
    tabs = tabs.filter((tab) => !(tab.projectPath === projectPath && tabKey(tab) === key))
    if (index >= 0 && selectedTab.get(projectPath) === key) {
      const rest = tabsOf(projectPath)
      const next = rest[index] ?? rest[index - 1]
      selectedTab.set(projectPath, next === undefined ? null : tabKey(next))
    }
    return index >= 0
  }
  const projectOr = <A>(path: string, run: () => A) =>
    Effect.suspend(() =>
      projects.some((p) => p.path === path)
        ? Effect.succeed(run())
        : Effect.fail(new ProjectNotOpen({ path })),
    )
  const tick = () => DateTime.makeUnsafe((clock += 1_000))
  const itemsOf = (sessionId: string) => {
    const items = transcripts.get(sessionId) ?? []
    transcripts.set(sessionId, items)
    return items
  }
  const fullToolCalls = new Map<string, TranscriptItem>()
  const publish = (item: TranscriptItem) => {
    itemsOf(item.sessionId).push(item)
    Effect.runSync(PubSub.publish(pubsub, { type: "upsert", item }))
  }

  const readMessages = (session: Session, steer: boolean) => {
    for (const message of session.pendingMessages) {
      publish({
        ...message,
        sessionId: session.id,
        position: itemsOf(session.id).length,
        at: 0,
        type: "message",
        role: "user",
        steer,
      })
    }
    saveSession({ ...sessions.get(session.id)!, pendingMessages: [] })
  }
  const saveSession = (changed: Session) => {
    const before = sessions.get(changed.id)
    const session =
      before && before.status !== changed.status
        ? {
            ...changed,
            statusChangedAt: tick(),
            unseen:
              (changed.status === "idle" || changed.status === "failed") &&
              (before.unseen ||
                before.status === "working" ||
                before.status === "waiting" ||
                before.status === "in_background"),
          }
        : changed
    sessions.set(session.id, session)
    const change: SessionChange =
      session.archivedAt === null
        ? { _tag: "changed", session }
        : { _tag: "removed", sessionId: session.id, projectPath: session.projectPath }
    Effect.runSync(PubSub.publish(sessionChanges, change))
    return session
  }
  const removeTab = (session: Session) => removeTabOf(session.projectPath, session.id)
  const sameTarget = (a: AnnotationTarget, b: AnnotationTarget) =>
    JSON.stringify(a) === JSON.stringify(b)
  const annotationsOf = (target: AnnotationTarget) =>
    [...annotations.values()].filter((annotation) => sameTarget(annotation.target, target))
  const keyOf = (kind: string, data: unknown) =>
    Object.hasOwn(annotationKinds, kind)
      ? (data as Record<string, unknown>)[annotationKinds[kind as keyof typeof annotationKinds].key]
      : undefined
  const removeAnnotation = (annotation: Annotation) => {
    annotations.delete(annotation.id)
    Effect.runSync(
      PubSub.publish(annotationChanges, {
        _tag: "removed",
        id: annotation.id,
        target: annotation.target,
      }),
    )
  }
  const reviewCommentsOf = (sessionId: string) =>
    [...reviewComments.values()].filter((comment) => comment.sessionId === sessionId)
  const removeReviewComment = (comment: ReviewComment) => {
    reviewComments.delete(comment.id)
    Effect.runSync(
      PubSub.publish(reviewCommentChanges, {
        _tag: "removed",
        id: comment.id,
        sessionId: comment.sessionId,
      }),
    )
  }
  const existing = (sessionId: string) =>
    Effect.suspend(() => {
      const session = sessions.get(sessionId)
      return session ? Effect.succeed(session) : Effect.fail(new SessionNotFound({ sessionId }))
    })

  const getItems = ({
    sessionId,
    position,
    before,
    after,
  }: {
    sessionId: string
    position: number | null
    before: number
    after: number
  }) =>
    Effect.sync(() => {
      const items = itemsOf(sessionId).filter((item) => !isSubagentStep(item))
      const anchor =
        position === null ? items.length : items.findIndex((i) => i.position >= position)
      const start = Math.max(0, anchor - before)
      const end = position === null ? items.length : Math.min(items.length, anchor + after)
      return {
        items: items.slice(start, end),
        hasBefore: start > 0,
        hasAfter: end < items.length,
      }
    })

  const client = Rpcs.of({
    "server.getVersion": () => Effect.succeed({ version: "0.0.0" }),
    "server.listHarnesses": () =>
      Effect.sync(() => ({
        harnesses: harnesses.map((offered) => ({
          id: offered.id,
          program: programs.has(offered.id)
            ? (programs.get(offered.id) ?? null)
            : offered.runOptions === null
              ? { name: offered.id, path: null, install: `install ${offered.id}` }
              : null,
        })),
        default: harness,
      })),
    "server.getRunOptions": ({ harness: asked }: { harness: Harness }) =>
      Effect.succeed(harnesses.find(({ id }) => id === asked)?.runOptions ?? null),
    "server.getHomeFolder": () => Effect.succeed({ path: "/Users/me" }),
    "server.doctor": () =>
      Effect.sync(() => ({
        version: "0.0.0",
        settings: { path: "~/.ivin/settings.json", problem: userSettings.problem },
        keybindings: { path: "~/.ivin/keybindings.json", problem: userKeybindings.problem },
        harnesses: [{ id: harness, program: null }],
        skills: [],
      })),
    "onboarding.get": () => Effect.sync(() => ({ due: onboarding.due })),
    "onboarding.finish": () =>
      Effect.sync(() => {
        onboarding.finishCalls++
        onboarding.due = false
      }),
    "log.writeError": (report: ErrorReport) => Effect.sync(() => void errorReports.push(report)),
    "plugin.list": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(laterPlugins), (subscription) =>
          Stream.fromIterable([...userPlugins]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.listBuiltin": () => Effect.sync(() => [...builtinPlugins]),
    "plugin.reportFailure": (failure: PluginFailure) =>
      Effect.sync(() => void pluginFailures.push(failure)),
    "plugin.lock": ({ id }) =>
      userPlugins.some((plugin) => plugin.id === id)
        ? Effect.void
        : Effect.fail(new PluginNotFound({ id })),
    "plugin.readLog": ({ id }: { id: string }) =>
      Effect.sync(() => pluginFailures.filter((f) => f.id === id).map((f) => f.reason)),
    "plugin.status": () => Effect.sync(() => [...pluginStatuses]),
    "plugin.commands": () =>
      Effect.sync(() =>
        [...pluginCommands.keys()].toSorted().map((command) => ({
          command,
          plugin: command.split(".")[0] ?? command,
          description: null,
        })),
      ),
    "plugin.run": ({ command, args }: { command: string; args: Schema.Json }) => {
      const handler = pluginCommands.get(command)
      return handler === undefined
        ? Effect.fail(new CommandNotFound({ command }))
        : Effect.promise(async () => (await handler(args)) ?? null)
    },
    "plugin.callTool": ({ command }: { command: string }) =>
      Effect.fail(new CommandNotFound({ command })),
    "plugin.fetch": () => Effect.fail(new PluginFetchFailed({ reason: "No network in tests." })),
    "plugin.setWindowVisible": () => Effect.void,
    "plugin.reload": ({ id }) =>
      userPlugins.some((plugin) => plugin.id === id)
        ? Effect.succeed({
            id,
            name: id,
            source: "user" as const,
            ui: "active" as const,
            server: "none" as const,
          })
        : Effect.fail(new PluginNotFound({ id })),
    "plugin.check": ({ id }) =>
      userPlugins.some((plugin) => plugin.id === id)
        ? Effect.succeed([])
        : Effect.fail(new PluginNotFound({ id })),
    "plugin.create": ({ id }) => Effect.succeed(`~/.ivin/plugins/${id}`),
    "plugin.setEnabled": ({ id, enabled, project }) =>
      Effect.sync(
        () => void pluginSwitches.push({ id, enabled, ...(project !== undefined && { project }) }),
      ),
    "plugin.onlyIn": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(pluginsOnlyInChanges), (subscription) =>
          Stream.make([...pluginsOnlyIn]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.projectPlugins": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(projectPluginChanges), (subscription) =>
          Stream.make([...projectPlugins]).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
          ),
        ),
      ),
    "plugin.trust": ({ project, id, hash }) =>
      Effect.suspend((): Effect.Effect<void, PluginNotFound | PluginContentChanged> => {
        const plugin = projectPlugins
          .find((state) => state.project === project)
          ?.plugins.find((candidate) => candidate.id === id)
        if (plugin === undefined) return Effect.fail(new PluginNotFound({ id }))
        if (plugin.hash !== hash) return Effect.fail(new PluginContentChanged({ id }))
        pluginTrusts.push({ project, id, hash })
        changeProject(project, (state) => ({
          ...state,
          plugins: state.plugins.map((candidate) =>
            candidate.id === id
              ? { ...candidate, state: "trusted" as const, files: [], diff: "" }
              : candidate,
          ),
        }))
        return Effect.void
      }),
    "plugin.setFullTrust": ({ project, enabled }) =>
      Effect.sync(() =>
        changeProject(project, (state) => ({
          ...state,
          fullTrust: enabled,
          // Full trust takes the files on disk, but never a change to the permissions.
          plugins: enabled
            ? state.plugins.map((plugin) =>
                plugin.permissionsChanged
                  ? plugin
                  : { ...plugin, state: "trusted" as const, files: [], diff: "" },
              )
            : state.plugins,
        })),
      ),
    "plugin.markChangesSeen": ({ project }) =>
      Effect.sync(() =>
        changeProject(project, (state) => ({
          ...state,
          changes: state.changes.map((change) => ({ ...change, seen: true })),
        })),
      ),
    "keybinding.edit": ({ edits }: { edits: ReadonlyArray<KeybindingEdit> }) =>
      userKeybindings.problem !== null
        ? Effect.fail(
            new KeybindingsFileInvalid({
              path: "~/.ivin/keybindings.json",
              ...userKeybindings.problem,
            }),
          )
        : Effect.sync(() => {
            const same = (a: Keybinding, b: Keybinding) =>
              a.key === b.key && a.command === b.command && a.when === b.when
            const keybindings = edits.reduce<ReadonlyArray<Keybinding>>((list, edit) => {
              switch (edit._tag) {
                case "add":
                  return [...list, edit.keybinding]
                case "remove": {
                  const index = list.findIndex((entry) => same(entry, edit.keybinding))
                  return index === -1 ? list : list.toSpliced(index, 1)
                }
                case "replace": {
                  const index = list.findIndex((entry) => same(entry, edit.keybinding))
                  return index === -1 ? [...list, edit.with] : list.with(index, edit.with)
                }
                case "reset":
                  return list.filter(
                    ({ command }) => command !== edit.command && command !== `-${edit.command}`,
                  )
              }
            }, userKeybindings.keybindings)
            userKeybindings = { keybindings, problem: null }
            Effect.runSync(PubSub.publish(keybindingChanges, userKeybindings))
          }),
    "keybinding.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(keybindingChanges), (subscription) =>
          Stream.make(userKeybindings).pipe(Stream.concat(Stream.fromSubscription(subscription))),
        ),
      ),
    "cli.getShellInstall": () => Effect.sync(() => shell.installed),
    "cli.installInShell": () =>
      Effect.suspend(() => {
        const next = shell.nextInstall
        if ("_tag" in next) return Effect.fail(next)
        shell.installed = next
        return Effect.succeed(next)
      }),
    "setting.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(settingChanges), (subscription) =>
          Stream.make(userSettings).pipe(Stream.concat(Stream.fromSubscription(subscription))),
        ),
      ),
    // Refuses while the file has a problem, as the server cannot edit a file it cannot parse.
    "setting.get": ({ path }) =>
      Effect.suspend(() => {
        let value: unknown = userSettings.settings
        for (const key of path === null ? [] : path.split(".")) {
          value = (value as Record<string, unknown> | undefined)?.[key]
        }
        return value === undefined
          ? Effect.fail(new SettingPathUnknown({ path: path ?? "", knownPaths: [] }))
          : Effect.succeed(value as Schema.Json)
      }),
    "setting.set": ({ path, value }: { path: string; value: unknown }) =>
      userSettings.problem !== null
        ? Effect.fail(
            new SettingsFileInvalid({
              path: "~/.ivin/settings.json",
              reason: "notJson",
              parseError: null,
            }),
          )
        : Effect.sync(() => {
            const plugin = userSettings.pluginSettings?.find(
              (setting) => `${setting.pluginId}.${setting.key}` === path,
            )
            if (plugin !== undefined) {
              userSettings = {
                ...userSettings,
                pluginSettings:
                  userSettings.pluginSettings?.map((setting) =>
                    setting === plugin
                      ? { ...setting, value: value as never, ignored: false }
                      : setting,
                  ) ?? [],
                problem: null,
              }
              Effect.runSync(PubSub.publish(settingChanges, userSettings))
              return
            }
            const [section, key] = path.split(".") as [string, string]
            const settings = structuredClone(userSettings.settings) as Record<
              string,
              Record<string, unknown>
            >
            settings[section]![key] = value
            userSettings = {
              ...userSettings,
              settings: settings as UserSettings["settings"],
              problem: null,
            }
            Effect.runSync(PubSub.publish(settingChanges, userSettings))
          }),
    "project.list": () => Effect.sync(openProjects),
    "project.open": ({ path, trust }: { path: string; trust?: boolean }) =>
      Effect.gen(function* () {
        if (untrustedProjects.has(path)) {
          if (!trust) {
            const folders = workspaceFolders.get(path)
            return yield* new ProjectNotTrusted(folders ? { path, folders } : { path })
          }
          untrustedProjects.delete(path)
        }
        if (!projects.some((p) => p.path === path)) {
          projects.push({
            path,
            name: path.split("/").at(-1)!,
            lastOpenedAt: tick(),
            folders: [path],
            workspace: false,
          })
        }
        selectedPath = path
        return openProjects()
      }),
    "project.setIcon": ({ path, change }: { path: string; change: ProjectIconChange }) =>
      Effect.suspend(() => {
        const index = projects.findIndex((p) => p.path === path)
        if (index < 0) return Effect.fail(new ProjectNotFound({ path }))
        const project = projects[index]!
        const { icon: current, ...rest } = project
        const kept = {
          ...(current?.seed !== undefined && { seed: current.seed }),
          ...(current?.hue !== undefined && { hue: current.hue }),
          ...(current?.image !== undefined && { image: current.image }),
        }
        const icon: ProjectIcon | undefined =
          change.kind === "reset"
            ? undefined
            : change.kind === "image"
              ? {
                  ...kept,
                  image:
                    change.file === undefined && kept.image !== undefined
                      ? kept.image
                      : { version: 1, mediaType: "image/png" },
                  shown: "image",
                }
              : {
                  ...kept,
                  ...(change.kind === "letter" && { shown: "letter" as const }),
                  ...(change.kind === "creature" &&
                    change.seed !== undefined && { seed: change.seed }),
                  ...(change.hue !== undefined && { hue: change.hue }),
                }
        projects[index] = icon === undefined ? rest : { ...rest, icon }
        return Effect.succeed(openProjects())
      }),
    "project.getIconImage": () =>
      Effect.succeed(
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      ),
    "project.getDefaults": ({ path }: { path: string }) =>
      Effect.succeed(projectDefaults.get(path) ?? noProjectDefaults),
    "project.setDefaults": ({ path, defaults }: { path: string; defaults: ProjectDefaults }) =>
      Effect.sync(() => {
        projectDefaults.set(path, defaults)
        return defaults
      }),
    "project.select": ({ path }: { path: string }) =>
      projectOr(path, () => {
        selectedPath = path
        return openProjects()
      }),
    "project.close": ({ path }: { path: string }) =>
      projectOr(path, () => {
        const index = projects.findIndex((p) => p.path === path)
        projects = projects.filter((p) => p.path !== path)
        tabs = tabs.filter((tab) => tab.projectPath !== path)
        selectedTab.delete(path)
        if (selectedPath === path)
          selectedPath = (projects[index] ?? projects[index - 1])?.path ?? null
        return openProjects()
      }),
    "tab.watchPushed": () => Stream.never,
    "tab.list": ({ projectPath }: { projectPath: string }) =>
      Effect.promise(async () => {
        await holdTabList
        return projectTabs(projectPath)
      }),
    "tab.open": ({ sessionId, after }: { sessionId: string; after?: string | undefined }) =>
      Effect.suspend((): Effect.Effect<ProjectTabs, SessionNotFound | ProjectNotOpen> => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        return projectOr(session.projectPath, () => {
          if (!tabs.some((tab) => tabKey(tab) === sessionId)) {
            const at = tabs.findIndex((tab) => tabKey(tab) === after)
            const tab: Tab = { kind: "session", sessionId, projectPath: session.projectPath }
            if (at < 0) tabs.push(tab)
            else tabs.splice(at + 1, 0, tab)
          }
          selectedTab.set(session.projectPath, sessionId)
          return projectTabs(session.projectPath)
        })
      }),
    "tab.close": ({ sessionId }: { sessionId: string }) =>
      Effect.suspend(() => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        if (removeTab(session)) {
          const stopped =
            userSettings.settings.tabs.stopAgentOnClose &&
            (session.status === "working" || session.status === "waiting")
          if (stopped) saveSession({ ...session, status: "idle" })
          const after = sessions.get(sessionId)!
          if (after.unseen) saveSession({ ...after, unseen: false })
        }
        return Effect.succeed(projectTabs(session.projectPath))
      }),
    "tab.openPage": ({ projectPath, page }: { projectPath: string; page: SubView }) =>
      projectOr(projectPath, () => {
        const key = pageTabKey(page)
        if (!tabsOf(projectPath).some((tab) => tabKey(tab) === key)) {
          tabs.push({ kind: "page", page, projectPath })
        }
        selectedTab.set(projectPath, key)
        return projectTabs(projectPath)
      }),
    "tab.closePage": ({ projectPath, page }: { projectPath: string; page: SubView }) =>
      Effect.sync(() => {
        removeTabOf(projectPath, pageTabKey(page))
        return projectTabs(projectPath)
      }),
    "tab.reorder": ({ projectPath, keys }: { projectPath: string; keys: ReadonlyArray<string> }) =>
      Effect.promise(async () => {
        if (holdReorder) {
          const ok = await holdReorder.wait
          holdReorder = null
          if (!ok) throw new Error("reorder failed")
        }
        const bar = tabsOf(projectPath)
        const named = keys.flatMap((key) => bar.filter((tab) => tabKey(tab) === key))
        const others = bar.filter((tab) => !keys.includes(tabKey(tab)))
        tabs = [...tabs.filter((tab) => tab.projectPath !== projectPath), ...named, ...others]
        return projectTabs(projectPath)
      }),
    "session.create": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() => {
        const at = tick()
        const session: Session = {
          id: `session-${nextId++}`,
          projectPath,
          workingFolder: projectPath,
          inWorktree: false,
          branch: "main",
          started: false,
          workingFolderDeleted: false,
          harness,
          providerSessionId: null,
          model: runOptions.model.default,
          effort: runOptions.effort.default,
          permissionMode: runOptions.permissionMode.default,
          relaunchFailure: null,
          firstMessageFailure: null,
          pendingMessages: [],
          unreadMessages: [],
          promptSuggestion: null,
          backgroundTasks: [],
          title: "New session",
          status: "idle",
          statusChangedAt: at,
          unseen: false,
          createdAt: at,
          lastActivityAt: at,
          archivedAt: null,
          lastImageNumber: 0,
          waitingFor: null,
        }
        sessions.set(session.id, session)
        return session
      }),
    "session.setRunOptions": ({
      sessionId,
      options: requested,
    }: {
      sessionId: string
      options: Partial<RunOptions>
    }) =>
      Effect.suspend(() => {
        const session = sessions.get(sessionId)
        if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
        for (const option of ["model", "effort", "permissionMode"] as const) {
          const to = requested[option]
          if (to === undefined || to === session[option] || !session.started) continue
          const items = itemsOf(sessionId)
          publish({
            id: `run-option-${nextId++}`,
            sessionId,
            position: (items.at(-1)?.position ?? -1) + 1,
            at: 0,
            type: "run_option",
            option,
            from: session[option],
            to,
            fromName: fakeNameOf(option, session[option]),
            toName: fakeNameOf(option, to),
          })
        }
        return Effect.succeed(saveSession({ ...session, ...requested, relaunchFailure: null }))
      }),
    "session.setHarness": ({ sessionId, harness: to }: { sessionId: string; harness: Harness }) =>
      Effect.suspend(
        (): Effect.Effect<
          Session,
          SessionNotFound | SessionAlreadyStarted | HarnessNotInstalled
        > => {
          const session = sessions.get(sessionId)
          if (!session) return Effect.fail(new SessionNotFound({ sessionId }))
          if (session.started) return Effect.fail(new SessionAlreadyStarted({ sessionId }))
          const offered = harnesses.find(({ id }) => id === to)?.runOptions ?? null
          if (offered === null) {
            return Effect.fail(new HarnessNotInstalled({ sessionId, harness: to, program: to }))
          }
          return Effect.succeed(
            saveSession({
              ...session,
              harness: to,
              model: offered.model.default,
              effort: offered.effort.default,
              permissionMode: offered.permissionMode.default,
            }),
          )
        },
      ),
    "session.watch": ({ projectPath }: { projectPath: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(sessionChanges), (subscription) =>
          Stream.fromIterable(
            [...sessions.values()]
              .filter((session) => session.archivedAt === null)
              .map((session): SessionChange => ({ _tag: "changed", session })),
          ).pipe(
            Stream.concat(Stream.fromSubscription(subscription)),
            Stream.filter(
              (change) =>
                (change._tag === "changed" ? change.session.projectPath : change.projectPath) ===
                projectPath,
            ),
          ),
        ),
      ),
    "session.listArchived": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() =>
        [...sessions.values()]
          .filter((session) => session.projectPath === projectPath && session.archivedAt !== null)
          .toSorted(
            (a, b) => DateTime.toEpochMillis(b.archivedAt!) - DateTime.toEpochMillis(a.archivedAt!),
          ),
      ),
    "session.archive": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => {
        removeTab(session)
        saveSession({ ...session, status: "idle", archivedAt: tick() })
      }),
    "session.restore": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => saveSession({ ...session, archivedAt: null })),
    "session.delete": ({ sessionId }: { sessionId: string }) =>
      Effect.map(existing(sessionId), (session) => {
        removeTab(session)
        sessions.delete(sessionId)
        transcripts.delete(sessionId)
        annotationsOf({ _tag: "session", sessionId }).forEach(removeAnnotation)
        Effect.runSync(
          PubSub.publish(sessionChanges, {
            _tag: "removed",
            sessionId,
            projectPath: session.projectPath,
          }),
        )
      }),
    "session.interrupt": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => {
        const waiting = sessions.get(sessionId)!
        if (waiting.pendingMessages.length > 0)
          return saveSession({
            ...waiting,
            pendingMessages: [],
            unreadMessages: [...waiting.unreadMessages, ...waiting.pendingMessages],
          })
        const items = itemsOf(sessionId)
        publish({
          id: `interruption-${nextId++}`,
          sessionId,
          position: items.length,
          at: 0,
          type: "interruption",
        })
        const session = sessions.get(sessionId)!
        return saveSession({
          ...session,
          status: "idle",
          backgroundTasks: [],
          pendingMessages: [],
          unreadMessages: [...session.unreadMessages, ...session.pendingMessages],
          lastActivityAt: tick(),
        })
      }),
    "session.withdrawMessage": ({
      sessionId,
      messageId,
    }: {
      sessionId: string
      messageId: string
    }) =>
      Effect.sync(() => {
        const session = sessions.get(sessionId)!
        const message = session.pendingMessages.find((pending) => pending.id === messageId)
        if (message === undefined) return session
        return saveSession({
          ...session,
          pendingMessages: session.pendingMessages.filter((pending) => pending !== message),
          unreadMessages: [...session.unreadMessages, message],
        })
      }),
    "session.sendNow": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => {
        const session = sessions.get(sessionId)!
        if (session.pendingMessages.length === 0) return session
        publish({
          id: `interruption-${nextId++}`,
          sessionId,
          position: itemsOf(sessionId).length,
          at: 0,
          type: "interruption",
        })
        readMessages(session, false)
        return saveSession({
          ...sessions.get(sessionId)!,
          status: "working",
          lastActivityAt: tick(),
        })
      }),
    "session.list": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() => [...sessions.values()].filter((s) => s.projectPath === projectPath)),
    "session.markSeen": ({ sessionId, statusChangedAt }) =>
      Effect.sync(() => {
        markedSeen.push(sessionId)
        const session = sessions.get(sessionId)
        if (
          session?.unseen &&
          session.statusChangedAt.epochMilliseconds === statusChangedAt.epochMilliseconds
        ) {
          saveSession({ ...session, unseen: false })
        }
      }),
    "session.rename": ({ sessionId, title }: { sessionId: string; title: string }) =>
      Effect.sync(() => {
        const renamed = { ...sessions.get(sessionId)!, title }
        sessions.set(sessionId, renamed)
        return renamed
      }),
    "session.sendMessage": (input) =>
      Effect.flatMap(
        Effect.promise(async () => {
          sentMessages.push(input)
          const held = hold
          hold = null
          if (held) {
            const ok = await held.wait
            if (!ok) throw new Error("send failed")
          }
          return sessions.get(input.sessionId)
        }),
        (session): Effect.Effect<Session, SessionNotFound | WorktreeNotCreated> =>
          session === undefined
            ? Effect.fail(new SessionNotFound({ sessionId: input.sessionId }))
            : worktreeFailure !== null
              ? Effect.sync(() =>
                  publish({
                    id: `error-${nextId++}`,
                    sessionId: input.sessionId,
                    position: itemsOf(input.sessionId).length,
                    at: 0,
                    type: "error",
                    message: worktreeFailure!,
                  }),
                ).pipe(
                  Effect.andThen(
                    Effect.fail(
                      new WorktreeNotCreated({ sessionId: input.sessionId, reason: "git" }),
                    ),
                  ),
                )
              : Effect.succeed(session),
      ).pipe(
        Effect.map((session) => {
          const items = itemsOf(input.sessionId)
          const isFirstMessage = !session.started
          const sent = input.images ?? []
          for (const image of sent) {
            storedImages.set(image.id, {
              id: image.id,
              sessionId: input.sessionId,
              bytes: Math.floor((image.base64.length * 3) / 4),
              sentAt: Date.now(),
              deleted: false,
            })
          }
          const unsent = {
            id: input.messageId,
            text: input.text,
            images: sent.map(({ id, number, mediaType }) => ({ id, number, mediaType })),
          }
          if (session.status === "working" || session.status === "waiting") {
            return saveSession({
              ...session,
              pendingMessages: [...session.pendingMessages, unsent],
              unreadMessages: [],
              promptSuggestion: null,
              backgroundTasks: [],
            })
          }
          publish({
            id: input.messageId,
            sessionId: input.sessionId,
            position: items.length,
            at: 0,
            type: "message",
            role: "user",
            text: input.text,
            images: sent.map(({ id, number, mediaType }) => ({ id, number, mediaType })),
            steer: false,
          })
          const choice = isFirstMessage ? input.workingFolder : undefined
          const worktree =
            choice?.kind === "new_worktree"
              ? {
                  path: `${session.projectPath}/.worktrees/ivin-generated`,
                  branch: "ivin/generated",
                }
              : choice?.kind === "existing_worktree"
                ? worktrees.find((w) => w.path === choice.path)
                : undefined
          const updated: Session = {
            ...session,
            ...(worktree && {
              workingFolder: worktree.path,
              inWorktree: true,
              branch: worktree.branch,
            }),
            started: true,
            workingFolderDeleted: false,
            relaunchFailure: null,
            firstMessageFailure: null,
            unreadMessages: [],
            promptSuggestion: null,
            backgroundTasks: [],
            status: "working",
            title: isFirstMessage ? input.text : session.title,
            lastActivityAt: tick(),
            archivedAt: null,
            lastImageNumber: Math.max(session.lastImageNumber, ...sent.map((i) => i.number)),
            waitingFor: null,
          }
          return saveSession(updated)
        }),
      ),
    "session.pickWorkingFolder": (input: {
      sessionId: string
      workingFolder: WorkingFolderChoice
    }) =>
      Effect.suspend(() => {
        const session = sessions.get(input.sessionId)
        if (session === undefined) {
          return Effect.fail(new SessionNotFound({ sessionId: input.sessionId }))
        }
        pickedFolders.push(input.workingFolder)
        const choice = input.workingFolder
        const folder =
          choice.kind === "checkout"
            ? { path: session.projectPath, inWorktree: false, branch: "main" }
            : choice.kind === "new_worktree"
              ? {
                  path: `${session.projectPath}/.worktrees/ivin-generated`,
                  inWorktree: true,
                  branch: "ivin/generated",
                }
              : {
                  path: choice.path,
                  inWorktree: true,
                  branch: worktrees.find((w) => w.path === choice.path)?.branch ?? null,
                }
        return Effect.succeed(
          saveSession({
            ...session,
            workingFolder: folder.path,
            inWorktree: folder.inWorktree,
            branch: folder.branch,
            workingFolderDeleted: false,
          }),
        )
      }),
    "file.listBrowsableFolders": ({ sessionId }: { sessionId: string }) =>
      Effect.suspend((): Effect.Effect<ReadonlyArray<BrowsableFolder>, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(
          fake.browsableFolders ?? [
            { path: session.workingFolder, branch: session.branch ?? null },
          ],
        )
      }),
    "file.listFolder": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      Effect.suspend(
        (): Effect.Effect<
          ReadonlyArray<FolderEntry>,
          SessionNotFound | WorkingFolderDeleted | FolderNotListed
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          if (!folders.has(rootOf(session, folder)))
            return Effect.fail(new WorkingFolderDeleted({ sessionId }))
          const listed =
            path === "" ? rootOf(session, folder) : `${rootOf(session, folder)}/${path}`
          listedFolders.push(listed)
          const entries = folders.get(listed)
          return entries === undefined
            ? Effect.fail(new FolderNotListed({ sessionId, path, reason: "missing" }))
            : Effect.succeed(entries)
        },
      ),
    "file.listOutsideFolder": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend(
        (): Effect.Effect<
          { folder: string; entries: ReadonlyArray<FolderEntry> },
          SessionNotFound | FolderNotListed
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          const names: Array<string> = []
          for (const name of `${session.projectPath}/${path}`.split("/")) {
            if (name === "..") names.pop()
            else if (name !== "" && name !== ".") names.push(name)
          }
          const folder = `/${names.join("/")}`
          const entries = folders.get(folder)
          return entries === undefined
            ? Effect.fail(new FolderNotListed({ sessionId, path, reason: "missing" }))
            : Effect.succeed({ folder, entries })
        },
      ),
    // Answers a path of `files` that its folder in `folders` names, or a path of `folders`.
    "file.exists": ({
      sessionId,
      folder,
      paths,
    }: {
      sessionId: string
      folder?: string
      paths: ReadonlyArray<string>
    }) =>
      Effect.suspend((): Effect.Effect<ReadonlyArray<ExistingPath>, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const isFile = (path: string) => {
          const at = path.lastIndexOf("/")
          const parent =
            at < 0 ? rootOf(session, folder) : `${rootOf(session, folder)}/${path.slice(0, at)}`
          const name = path.slice(at + 1)
          return (
            files.has(`${rootOf(session, folder)}/${path}`) &&
            (folders.get(parent) ?? []).some((entry) => entry.name === name)
          )
        }
        const kindOf = (path: string): ExistingPath["kind"] | null =>
          isFile(path)
            ? "file"
            : folders.has(`${rootOf(session, folder)}/${path.replace(/\/$/, "")}`)
              ? "folder"
              : null
        return Effect.succeed(
          paths.flatMap((path) => {
            const kind = kindOf(path)
            return kind === null ? [] : [{ path, kind }]
          }),
        )
      }),
    "file.listFiles": ({
      sessionId,
      folder,
      generation,
    }: {
      sessionId: string
      folder?: string
      generation?: string
    }) =>
      Effect.suspend(
        (): Effect.Effect<
          FileListed | FileListUnchanged,
          SessionNotFound | WorkingFolderDeleted
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          if (!folders.has(rootOf(session, folder)))
            return Effect.fail(new WorkingFolderDeleted({ sessionId }))
          if (generation === String(diskChangeCount)) return Effect.succeed({ _tag: "unchanged" })
          fileListings++
          return Effect.succeed({
            _tag: "listed",
            paths: filesUnder(rootOf(session, folder), ""),
            truncated: fake.truncatedListing,
            generation: String(diskChangeCount),
          })
        },
      ),
    "file.gitStatus": ({ sessionId, folder }: { sessionId: string; folder?: string }) =>
      Effect.suspend(() => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(gitStatus.get(rootOf(session, folder)) ?? [])
      }),
    "file.listChanges": ({ sessionId }: { sessionId: string }) =>
      Effect.suspend((): Effect.Effect<ChangeList, SessionNotFound | GitFailed> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const listed = changes.get(session.workingFolder) ?? { kind: "listed", changes: [] }
        return "gitMessage" in listed
          ? Effect.fail(new GitFailed({ sessionId, gitMessage: listed.gitMessage }))
          : Effect.succeed(listed)
      }),
    "file.readDiff": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend((): Effect.Effect<FileDiff, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(
          diffs.get(`${session.workingFolder}/${path}`) ?? { kind: "unchanged" },
        )
      }),
    "file.listCommittedChanges": ({
      sessionId,
      base,
      bases,
    }: {
      sessionId: string
      base?: string
      bases?: Readonly<Record<string, string>>
    }) =>
      Effect.suspend((): Effect.Effect<CommittedChangeList, SessionNotFound | GitFailed> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const asked =
          bases === undefined
            ? base
            : Object.entries(bases)
                .map(([name, picked]) => `${name}=${picked}`)
                .join(",")
        const listed = committedChanges.get(`${session.workingFolder}\n${asked}`) ??
          committedChanges.get(session.workingFolder) ?? {
            kind: "listed",
            base: "origin/main",
            changes: [],
          }
        if ("gitMessage" in listed)
          return Effect.fail(new GitFailed({ sessionId, gitMessage: listed.gitMessage }))
        return Effect.succeed(
          listed.kind === "listed"
            ? { ...listed, automatic: listed.automatic ?? { base: listed.base } }
            : listed,
        )
      }),
    "file.listBaseBranches": () => Effect.sync(() => ({ ...baseBranches })),
    "file.readCommittedDiff": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend((): Effect.Effect<FileDiff, SessionNotFound> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        return Effect.succeed(
          committedDiffs.get(`${session.workingFolder}/${path}`) ?? { kind: "unchanged" },
        )
      }),
    "file.discardChanges": ({
      sessionId,
      paths,
    }: {
      sessionId: string
      paths: ReadonlyArray<string>
    }) =>
      Effect.suspend((): Effect.Effect<void, SessionNotFound | GitFailed> => {
        const session = sessions.get(sessionId)
        if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
        const { workingFolder } = session
        const gitMessage = paths
          .map((path) => discardFailures.get(`${workingFolder}/${path}`))
          .find((message) => message !== undefined)
        if (gitMessage !== undefined) return Effect.fail(new GitFailed({ sessionId, gitMessage }))
        const listed = changes.get(workingFolder)
        if (listed !== undefined && "changes" in listed)
          changes.set(workingFolder, {
            kind: "listed",
            changes: listed.changes.filter((change) => !paths.includes(change.path)),
          })
        return PubSub.publish(diskChanges, { workingFolder, change: { paths } }).pipe(Effect.asVoid)
      }),
    // The lines of the `files` under the working folder that match, as git grep finds them.
    "file.searchText": ({
      sessionId,
      folder,
      query,
    }: {
      sessionId: string
      folder?: string
      query: TextSearchQuery
    }) =>
      Stream.unwrap(
        Effect.suspend(
          (): Effect.Effect<
            Stream.Stream<TextSearchProgress>,
            SessionNotFound | WorkingFolderDeleted | InvalidSearchPattern
          > => {
            textSearches.push(query)
            const session = sessions.get(sessionId)
            if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
            const root = rootOf(session, folder)
            if (!folders.has(root)) return Effect.fail(new WorkingFolderDeleted({ sessionId }))
            let pattern: RegExp
            try {
              const source = query.regex
                ? query.text
                : query.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
              pattern = new RegExp(
                query.wholeWord ? `\\b(?:${source})\\b` : source,
                query.matchCase ? "g" : "gi",
              )
            } catch {
              return Effect.fail(
                new InvalidSearchPattern({
                  sessionId,
                  gitMessage: `fatal: -e option, '${query.text}': parentheses not balanced`,
                }),
              )
            }
            const searched = new Set(filesUnder(root, ""))
            const found: Array<TextSearchFile> = []
            for (const [absolute, file] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
              const path = absolute.slice(root.length + 1)
              if (
                !absolute.startsWith(`${root}/`) ||
                typeof file === "string" ||
                file.kind !== "text"
              )
                continue
              if (!query.ignored && !searched.has(path)) continue
              const lines = file.text.split("\n").flatMap((text, index) => {
                const matches = [...text.matchAll(pattern)].map(
                  (match) => [match.index, match.index + match[0].length] as const,
                )
                return matches.length === 0 ? [] : [{ line: index + 1, text, offset: 0, matches }]
              })
              if (lines.length > 0) found.push({ path, lines })
            }
            return Effect.succeed(
              Stream.fromIterable<TextSearchProgress>([
                { kind: "files", files: found },
                { kind: "done", limited: false },
              ]),
            )
          },
        ),
      ),
    "file.watch": ({ sessionId, folder }: { sessionId: string; folder?: string }) =>
      Stream.unwrap(
        Effect.suspend(() => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          return Effect.map(PubSub.subscribe(diskChanges), (subscription) =>
            Stream.fromSubscription(subscription).pipe(
              Stream.filter(({ workingFolder }) => workingFolder === rootOf(session, folder)),
              Stream.map(({ change }) => change),
            ),
          )
        }),
      ),
    "file.readFile": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      Effect.promise(() => holdRead ?? Promise.resolve()).pipe(
        Effect.andThen(
          (): Effect.Effect<FileContent, SessionNotFound | WorkingFolderDeleted | FileNotRead> => {
            holdRead = null
            const session = sessions.get(sessionId)
            if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
            const file = files.get(`${rootOf(session, folder)}/${path}`)
            if (file === undefined)
              return Effect.fail(new FileNotRead({ sessionId, path, reason: "missing" }))
            if (file === "unreadable")
              return Effect.fail(new FileNotRead({ sessionId, path, reason: "unreadable" }))
            return Effect.succeed(file.kind === "text" ? { ...file, version: file.text } : file)
          },
        ),
      ),
    "file.readOutsideFile": ({ sessionId, path }: { sessionId: string; path: string }) =>
      Effect.suspend((): Effect.Effect<FileContent, SessionNotFound | FileNotRead> => {
        if (!sessions.has(sessionId)) return Effect.fail(new SessionNotFound({ sessionId }))
        const file = path.startsWith("/") ? files.get(path) : undefined
        if (file === undefined)
          return Effect.fail(new FileNotRead({ sessionId, path, reason: "missing" }))
        if (file === "unreadable")
          return Effect.fail(new FileNotRead({ sessionId, path, reason: "unreadable" }))
        return Effect.succeed(file.kind === "text" ? { ...file, version: file.text } : file)
      }),
    "file.createFile": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      changeEntry("file.createFile", sessionId, folder, [path], (workingFolder) => {
        addEntry(workingFolder, path, { name: splitPath(path).name, kind: "file", ignored: false })
        files.set(absoluteIn(workingFolder, path), { kind: "text", text: "" })
      }),
    "file.createFolder": ({
      sessionId,
      folder,
      path,
    }: {
      sessionId: string
      folder?: string
      path: string
    }) =>
      changeEntry("file.createFolder", sessionId, folder, [path], (workingFolder) => {
        addEntry(workingFolder, path, {
          name: splitPath(path).name,
          kind: "folder",
          ignored: false,
        })
        folders.set(absoluteIn(workingFolder, path), [])
      }),
    "file.moveEntry": ({
      sessionId,
      folder,
      from,
      to,
    }: {
      sessionId: string
      folder?: string
      from: string
      to: string
    }) =>
      changeEntry("file.moveEntry", sessionId, folder, [from, to], (workingFolder) => {
        const entry = entryAt(workingFolder, from)
        if (entry === undefined) return
        removeEntry(workingFolder, from)
        addEntry(workingFolder, to, { ...entry, name: splitPath(to).name })
        if (entry.kind === "folder") carryFolders(workingFolder, from, to, true)
      }),
    "file.copyEntry": ({
      sessionId,
      folder,
      from,
      to,
    }: {
      sessionId: string
      folder?: string
      from: string
      to: string
    }) =>
      changeEntry("file.copyEntry", sessionId, folder, [from, to], (workingFolder) => {
        const entry = entryAt(workingFolder, from)
        if (entry === undefined) return
        addEntry(workingFolder, to, { ...entry, name: splitPath(to).name })
        if (entry.kind === "folder") carryFolders(workingFolder, from, to, false)
      }),
    "file.writeFile": ({
      sessionId,
      folder,
      path,
      text,
      expectedVersion,
    }: {
      sessionId: string
      folder?: string
      path: string
      text: string
      expectedVersion: string | null
    }) =>
      Effect.suspend(
        (): Effect.Effect<
          { version: string },
          SessionNotFound | FileChangedOnDisk | FileNotWritten
        > => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          const at = `${rootOf(session, folder)}/${path}`
          const file = files.get(at)
          const onDisk = file !== undefined && file !== "unreadable" && file.kind === "text"
          if (expectedVersion !== null && (!onDisk || file.text !== expectedVersion))
            return Effect.fail(new FileChangedOnDisk({ sessionId, path }))
          if (fake.unwritable)
            return Effect.fail(new FileNotWritten({ sessionId, path, reason: "unwritable" }))
          files.set(at, { kind: "text", text })
          return Effect.succeed({ version: text })
        },
      ),
    "tab.listSubViews": ({ sessionId }: { sessionId: string }) =>
      withSession(sessionId, () => subViewsOf(sessionId)),
    "tab.openSubView": ({ sessionId, subView }: { sessionId: string; subView: SubView }) =>
      withSession(sessionId, () => {
        const next = withSubViewOpen(subViewsOf(sessionId), subView)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.closeSubView": ({ sessionId, subView }: { sessionId: string; subView: SubView }) =>
      withSession(sessionId, () => {
        const next = withSubViewClosed(subViewsOf(sessionId), subView)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.reorderSubViews": ({
      sessionId,
      keys,
    }: {
      sessionId: string
      keys: ReadonlyArray<string>
    }) =>
      withSession(sessionId, () => {
        const next = withSubViewsReordered(subViewsOf(sessionId), keys)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.setFullWidth": ({ sessionId, fullWidth }: { sessionId: string; fullWidth: boolean }) =>
      withSession(sessionId, () => {
        const next = withFullWidth(subViewsOf(sessionId), fullWidth)
        subViews.set(sessionId, next)
        return next
      }),
    "tab.selectSessionTab": ({ sessionId }: { sessionId: string }) =>
      withSession(sessionId, () => {
        const next = withSessionTabSelected(subViewsOf(sessionId))
        subViews.set(sessionId, next)
        return next
      }),
    "terminal.open": ({
      sessionId,
      cols,
      rows,
    }: {
      sessionId: string
      cols: number
      rows: number
    }) =>
      Effect.suspend(
        (): Effect.Effect<Terminal, SessionNotFound | WorkingFolderDeleted | ProjectNotTrusted> => {
          const session = sessions.get(sessionId)
          if (session === undefined) return Effect.fail(new SessionNotFound({ sessionId }))
          if (terminals.failOpenWith === "WorkingFolderDeleted")
            return Effect.fail(new WorkingFolderDeleted({ sessionId }))
          if (terminals.failOpenWith === "ProjectNotTrusted")
            return Effect.fail(new ProjectNotTrusted({ path: session.projectPath }))
          const terminal: Terminal = {
            id: `t${nextId++}`,
            sessionId,
            projectPath: session.projectPath,
            folder: session.workingFolder,
            title: "zsh",
            renamed: false,
            busy: false,
            state: { _tag: "running" },
          }
          terminalList.set(terminal.id, terminal)
          terminals.sizes.push({ terminalId: terminal.id, cols, rows })
          Effect.runSync(PubSub.publish(terminalChanges, sessionId))
          return Effect.succeed(terminal)
        },
      ),
    "terminal.restart": ({ terminalId }: { terminalId: string; cols: number; rows: number }) =>
      Effect.suspend(() => {
        const terminal = terminalList.get(terminalId)
        if (terminal === undefined) return Effect.fail(new TerminalNotFound({ terminalId }))
        terminals.restarted.push(terminalId)
        terminalScreens.set(terminalId, "")
        terminals.update(terminalId, { state: { _tag: "running" }, busy: false })
        emitOutput(terminalId, { _tag: "reset", data: "" })
        return Effect.succeed(terminalList.get(terminalId)!)
      }),
    "terminal.write": ({ terminalId, data }: { terminalId: string; data: string }) =>
      Effect.sync(() => void terminals.written.push({ terminalId, data })),
    "terminal.resize": ({
      terminalId,
      cols,
      rows,
    }: {
      terminalId: string
      cols: number
      rows: number
    }) => Effect.sync(() => void terminals.sizes.push({ terminalId, cols, rows })),
    "terminal.rename": ({ terminalId, title }: { terminalId: string; title: string | null }) =>
      Effect.suspend(() => {
        const terminal = terminalList.get(terminalId)
        if (terminal === undefined) return Effect.fail(new TerminalNotFound({ terminalId }))
        terminals.renames.push({ terminalId, title })
        terminals.update(terminalId, { renamed: title !== null, title: title ?? "zsh" })
        return Effect.succeed(terminalList.get(terminalId)!)
      }),
    "terminal.close": ({ terminalId }: { terminalId: string }) =>
      Effect.sync(() => {
        const terminal = terminalList.get(terminalId)
        terminals.closed.push(terminalId)
        terminalList.delete(terminalId)
        if (terminal) Effect.runSync(PubSub.publish(terminalChanges, terminal.sessionId))
      }),
    "terminal.watch": ({ sessionId }: { sessionId: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(terminalChanges), (subscription) =>
          Stream.make(terminals.list(sessionId)).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter((changed) => changed === sessionId),
                Stream.map(() => terminals.list(sessionId)),
              ),
            ),
          ),
        ),
      ),
    "terminal.output": ({ terminalId }: { terminalId: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(terminalOutputs), (subscription) =>
          terminalList.has(terminalId)
            ? Stream.make({
                _tag: "reset",
                data: terminalScreens.get(terminalId) ?? "",
              }).pipe(
                Stream.concat(
                  Stream.fromSubscription(subscription).pipe(
                    Stream.filter(({ id }) => id === terminalId),
                    Stream.map(({ event }) => event),
                  ),
                ),
              )
            : Stream.fail(new TerminalNotFound({ terminalId })),
        ),
      ),
    "miniApp.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(miniAppChanges), (subscription) =>
          Stream.suspend(() => Stream.make(miniAppListing)).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(Stream.map(() => miniAppListing)),
            ),
          ),
        ),
      ),
    "miniApp.list": () => Effect.succeed(miniAppListing),
    "miniApp.appsFolder": () => Effect.succeed(null),
    "miniApp.commands": () => Stream.never,
    "miniApp.windowRequests": () => Stream.never,
    "miniApp.runCommand": ({ command }: { command: string }) =>
      Effect.fail(new CommandNotFound({ command })),
    "miniApp.setTheme": () => Effect.void,
    "miniApp.start": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Effect.suspend(() => {
        miniApps.calls.push({ call: "start", appId, ...(folder !== undefined && { folder }) })
        const run = miniAppRunOf(appId, folder, projectPath)
        return run === undefined ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(run)
      }),
    "miniApp.stop": ({ appId, folder }: { appId: string; folder?: string }) =>
      Effect.sync(() => {
        miniApps.calls.push({ call: "stop", appId, ...(folder !== undefined && { folder }) })
      }),
    "miniApp.restart": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Effect.suspend(() => {
        miniApps.calls.push({ call: "restart", appId, ...(folder !== undefined && { folder }) })
        const run = miniAppRunOf(appId, folder, projectPath)
        return run === undefined ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(run)
      }),
    "miniApp.attach": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(miniAppChanges), (subscription): AttachedRuns => {
          const app = miniAppListing.apps.find((candidate) => candidate.id === appId)
          if (app === undefined) return Stream.fail(new MiniAppNotFound({ appId }))
          if (app.trust !== "trusted") return Stream.fail(new MiniAppNotTrusted({ appId }))
          // As the server: a user mini-app's attach keeps the run its `display` gave when it began.
          const actsIn =
            app.scope === "user" && app.display === "background" ? undefined : projectPath
          const key = miniAppKey(appId, folder, actsIn)
          const runs = Stream.suspend(() => {
            const run =
              app.scope === "user"
                ? miniAppListing.apps
                    .find((candidate) => candidate.id === appId)
                    ?.runs.find(
                      (one) =>
                        (folder === undefined || one.folder === folder) &&
                        one.projectPath === (actsIn ?? null),
                    )
                : miniAppRunOf(appId, folder, projectPath)
            return Stream.make(
              run ?? {
                folder: folder ?? appId,
                projectPath: actsIn ?? null,
                sessionId: null,
                state: { _tag: "stopped" as const },
              },
            )
          })
          return runs.pipe(
            Stream.concat(Stream.fromSubscription(subscription).pipe(Stream.flatMap(() => runs))),
            Stream.ensuring(
              Effect.sync(() => void miniApps.held.set(key, (miniApps.held.get(key) ?? 1) - 1)),
            ),
            Stream.onStart(
              Effect.sync(() => void miniApps.held.set(key, (miniApps.held.get(key) ?? 0) + 1)),
            ),
          )
        }),
      ),
    "miniApp.output": ({
      appId,
      folder,
      projectPath,
    }: {
      appId: string
      folder?: string
      projectPath?: string
    }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(miniAppOutputEvents), (subscription) => {
          const key = miniAppKey(appId, folder, projectPath)
          return Stream.suspend(() =>
            Stream.make({ _tag: "reset" as const, data: miniAppOutputs.get(key) ?? "" }),
          ).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter((entry) => entry.key === key),
                Stream.map(({ event }) => event),
              ),
            ),
          )
        }),
      ),
    "miniApp.trust": ({ appId, hash }: { appId: string; hash: string }) =>
      Effect.sync(() => void miniApps.calls.push({ call: "trust", appId, hash })),
    "miniApp.startEdit": ({ appId, sessionId }: { appId: string; sessionId: string }) =>
      Effect.suspend(() => {
        miniApps.calls.push({ call: "startEdit", appId, sessionId })
        const run = miniAppRunOf(appId, undefined)
        return run === undefined ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(run)
      }),
    "languageServer.resolve": ({ path }: { path: string }) =>
      Effect.succeed(
        languageServer.resolutions.get(path) ?? {
          _tag: "unavailable" as const,
          reason: "none" as const,
        },
      ),
    "languageServer.messages": ({ serverId }: { serverId: string }) =>
      Stream.unwrap(
        Effect.suspend(() =>
          languageServer.unknown
            ? Effect.fail(new LanguageServerNotFound({ serverId }))
            : Effect.void,
        ).pipe(
          Effect.andThen(
            Effect.map(PubSub.subscribe(languageEvents), (subscription) => {
              languageListeners++
              for (const event of unheardMessages.splice(0)) {
                Effect.runSync(PubSub.publish(languageEvents, event))
              }
              return Stream.fromSubscription(subscription).pipe(
                Stream.ensuring(Effect.sync(() => void languageListeners--)),
              )
            }),
          ),
        ),
      ),
    "languageServer.send": ({ data }: { data: string }) =>
      Effect.sync(() => {
        languageServer.sent.push(data)
        languageServer.onSend?.(data)
      }),
    "languageServer.show": ({ viewId, shown }: { viewId: string; shown: boolean }) =>
      Effect.sync(() => void languageServer.shows.push({ viewId, shown })),
    "worktree.list": ({ projectPath }: { projectPath: string }) =>
      listingFailure === null
        ? Effect.sync(() => [...worktrees])
        : Effect.fail(new WorktreeGitFailed({ projectPath, gitMessage: listingFailure })),
    "worktree.newBase": () => Effect.succeed("origin/main"),
    "worktree.checkoutStatus": () => Effect.sync(checkoutStatus),
    "session.switchToDefaultBranch": ({ sessionId, localChanges }) =>
      checkout.dirty && !localChanges
        ? Effect.fail(new CheckoutHasLocalChanges({ sessionId }))
        : Effect.sync(() => {
            if (localChanges) localChangesChoices.push(localChanges)
            Object.assign(checkout, { branch: checkout.defaultBranch, behind: 0, dirty: false })
            return saveSession({ ...sessions.get(sessionId)!, branch: checkout.branch })
          }),
    "session.fastForward": ({ sessionId, stash }) =>
      checkout.dirty && checkout.pullRefusal !== null && stash !== true
        ? Effect.fail(
            new GitRefused({
              sessionId,
              message: checkout.pullRefusal,
              blockedByLocalChanges: true,
            }),
          )
        : Effect.sync(() => {
            if (stash === true) localChangesChoices.push("stash before pull")
            Object.assign(checkout, { behind: 0, dirty: stash === true ? false : checkout.dirty })
            return sessions.get(sessionId)!
          }),
    "worktree.listBranches": ({ projectPath }: { projectPath: string }) =>
      listingFailure !== null
        ? Stream.fail(new WorktreeGitFailed({ projectPath, gitMessage: listingFailure }))
        : Stream.make({
            branches: branches.filter((b) => !b.remote),
            fetch: "fetching" as const,
          }).pipe(
            Stream.concat(
              Stream.fromEffect(
                Effect.promise(async () => {
                  const fetched = holdFetch === null ? true : await holdFetch
                  holdFetch = null
                  return fetched
                    ? { branches: [...branches], fetch: "done" as const }
                    : { branches: branches.filter((b) => !b.remote), fetch: "failed" as const }
                }),
              ),
            ),
          ),
    "session.pickBranch": (input: { sessionId: string; name: string; remote: boolean }) =>
      Effect.suspend((): Effect.Effect<Session, CheckoutRefused> => {
        if (checkoutFailure !== null) {
          return Effect.fail(
            new CheckoutRefused({ sessionId: input.sessionId, gitMessage: checkoutFailure }),
          )
        }
        const session = sessions.get(input.sessionId)!
        const name = input.remote ? input.name.slice("origin/".length) : input.name
        const holder = branches.find((b) => !b.remote && b.name === name)?.worktreePath ?? null
        const workingFolder = holder ?? session.workingFolder
        return Effect.succeed(
          saveSession({
            ...session,
            workingFolder,
            inWorktree: workingFolder !== session.projectPath,
            branch: name,
          }),
        )
      }),
    "session.answerApproval": (input: {
      sessionId: string
      requestId: string
      allow: boolean
      choice?: string | undefined
    }) =>
      Effect.sync(() => {
        const items = itemsOf(input.sessionId)
        const index = items.findIndex(
          (i) => i.type === "approval" && i.requestId === input.requestId,
        )
        const item = items[index]
        if (item?.type === "approval") {
          const answered = {
            ...item,
            decision: input.allow ? ("allow" as const) : ("deny" as const),
            ...(input.choice === undefined ? {} : { choice: input.choice }),
          }
          items[index] = answered
          Effect.runSync(PubSub.publish(pubsub, { type: "upsert", item: answered }))
        }
        const updated = { ...sessions.get(input.sessionId)!, status: "working" as const }
        sessions.set(input.sessionId, updated)
        return updated
      }),
    "session.answerQuestion": (input: {
      sessionId: string
      requestId: string
      answers: ReadonlyArray<QuestionAnswer> | null
    }) =>
      Effect.sync(() => {
        const items = itemsOf(input.sessionId)
        const index = items.findIndex(
          (i) => i.type === "question" && i.requestId === input.requestId,
        )
        const item = items[index]
        if (item?.type === "question") {
          const answered =
            input.answers === null
              ? { ...item, status: "declined" as const }
              : { ...item, status: "answered" as const, answers: input.answers }
          items[index] = answered
          Effect.runSync(PubSub.publish(pubsub, { type: "upsert", item: answered }))
        }
        const updated = { ...sessions.get(input.sessionId)!, status: "working" as const }
        sessions.set(input.sessionId, updated)
        return updated
      }),
    "transcript.getItems": getItems,
    "transcript.getItemPosition": ({
      sessionId,
      itemId,
    }: {
      sessionId: string
      itemId: string
    }) => {
      const item = itemsOf(sessionId).find((i) => i.id === itemId && !isSubagentStep(i))
      return item
        ? Effect.succeed(item.position)
        : Effect.fail(new TranscriptItemNotFound({ sessionId, itemId }))
    },
    "transcript.getTaskItems": ({
      sessionId,
      toolCallId,
    }: {
      sessionId: string
      toolCallId: string
    }) =>
      Effect.sync(() =>
        itemsOf(sessionId).filter(
          (item) => "parentToolCallId" in item && item.parentToolCallId === toolCallId,
        ),
      ),
    "transcript.getToolCall": ({ sessionId, itemId }: { sessionId: string; itemId: string }) => {
      const item =
        fullToolCalls.get(`${sessionId}\n${itemId}`) ??
        itemsOf(sessionId).find((candidate) => candidate.id === itemId)
      return item?.type === "tool_call"
        ? Effect.succeed(item)
        : Effect.fail(new TranscriptItemNotFound({ sessionId, itemId }))
    },
    "session.stopTask": ({ sessionId, taskId }: { sessionId: string; taskId: string }) =>
      Effect.sync(() => void stoppedTasks.push(`${sessionId}/${taskId}`)),
    "session.listAgentCommands": ({ sessionId }: { sessionId: string }) =>
      sessions.has(sessionId)
        ? Effect.sync(() => fake.agentCommands)
        : Effect.fail(new SessionNotFound({ sessionId })),
    "session.taskOutput": ({ sessionId, taskId }: { sessionId: string; taskId: string }) =>
      Effect.sync(() => taskOutputs.get(`${sessionId}/${taskId}`) ?? null),
    "transcript.watchUsage": ({ sessionId }: { sessionId: string }) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(pubsub)
          const total = () => {
            const usages = itemsOf(sessionId).filter((item) => item.type === "usage")
            return usages.length === 0
              ? null
              : {
                  contextTokens: usages.at(-1)!.inputTokens,
                  contextSize: null,
                  model: null,
                  inputTokens: usages.reduce((sum, u) => sum + u.inputTokens, 0),
                  outputTokens: usages.reduce((sum, u) => sum + u.outputTokens, 0),
                  cacheReadTokens: 0,
                  cacheWriteTokens: 0,
                  costUsd: usages.reduce((sum, u) => sum + (u.costUsd ?? 0), 0),
                }
          }
          return Stream.make(total()).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter(
                  (change) =>
                    change.type === "upsert" &&
                    change.item.sessionId === sessionId &&
                    change.item.type === "usage",
                ),
                Stream.map(total),
              ),
            ),
          )
        }),
      ),
    "transcript.listImages": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() =>
        itemsOf(sessionId).flatMap((item) =>
          item.type === "message" && item.role === "user"
            ? item.images.map((image) => ({ ...image, messageId: item.id, messageText: item.text }))
            : [],
        ),
      ),
    "transcript.listUserMessages": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => messageMarks([], itemsOf(sessionId))),
    "transcript.listSentMessages": ({ projectPath }: { projectPath: string }) =>
      Effect.sync(() =>
        [...sessions.values()]
          .filter((session) => session.projectPath === projectPath)
          .flatMap((session) =>
            itemsOf(session.id).flatMap((item, index) =>
              item.type === "message" && item.role === "user"
                ? [{ item, index, sessionId: session.id }]
                : [],
            ),
          )
          .sort((a, b) => b.item.at - a.item.at || b.index - a.index)
          .map(({ item, sessionId }) => ({
            id: item.id,
            sessionId,
            text: item.text,
            images: item.images,
          })),
      ),
    "transcript.attachFile": ({ sessionId, path }: { sessionId: string; path: string }) => {
      const found = attachableFiles.get(path)
      const name = path.slice(path.lastIndexOf("/") + 1)
      return typeof found === "number"
        ? Effect.succeed({ path: `/data/files/${sessionId}/${name}`, bytes: found })
        : Effect.fail(new AttachedFileRefused({ name, reason: found ?? "unreadable" }))
    },
    "transcript.getImageSpace": (selection: ImageSelection) =>
      Effect.sync(() => spaceOf(selectedImages(selection))),
    "transcript.deleteImages": (selection: ImageSelection) =>
      Effect.sync(() => {
        const kept = selectedImages(selection)
        for (const image of kept) image.deleted = true
        return { ...spaceOf(kept), imageIds: kept.map((image) => image.id) }
      }),
    "annotation.add": ({
      target,
      ns,
      kind,
      data,
    }: {
      target: AnnotationTarget
      ns: string
      kind: string
      data: Annotation["data"]
    }) =>
      Effect.sync(() => {
        const at = tick()
        const key = keyOf(kind, data)
        const same = annotationsOf(target).find(
          (a) => key !== undefined && a.ns === ns && a.kind === kind && keyOf(kind, a.data) === key,
        )
        const annotation: Annotation = same
          ? { ...same, data, updatedAt: at }
          : { id: `annotation-${nextId++}`, target, ns, kind, data, createdAt: at, updatedAt: at }
        annotations.set(annotation.id, annotation)
        Effect.runSync(PubSub.publish(annotationChanges, { _tag: "changed", annotation }))
        return annotation
      }),
    "annotation.remove": ({ id }: { id: string }) =>
      Effect.suspend(() => {
        if (fake.annotationRemovalFails) return Effect.die(new Error("connection lost"))
        const annotation = annotations.get(id)
        if (!annotation) return Effect.fail(new AnnotationNotFound({ id }))
        removeAnnotation(annotation)
        return Effect.void
      }),
    "annotation.list": ({ target, kind }: { target: AnnotationTarget; kind: string | null }) =>
      Effect.sync(() => annotationsOf(target).filter((a) => kind === null || a.kind === kind)),
    "annotation.watch": ({ target }: { target: AnnotationTarget }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(annotationChanges), (subscription) =>
          Stream.fromIterable(
            annotationsOf(target).map((annotation): AnnotationChange => ({
              _tag: "changed",
              annotation,
            })),
          ).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter((change) =>
                  sameTarget(
                    change._tag === "changed" ? change.annotation.target : change.target,
                    target,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    "reviewComment.add": (fields: Omit<ReviewComment, "id" | "createdAt" | "updatedAt">) =>
      Effect.flatMap(existing(fields.sessionId), () =>
        Effect.sync(() => {
          const at = tick()
          const comment: ReviewComment = {
            ...fields,
            id: `review-comment-${nextId++}`,
            createdAt: at,
            updatedAt: at,
          }
          reviewComments.set(comment.id, comment)
          Effect.runSync(PubSub.publish(reviewCommentChanges, { _tag: "changed", comment }))
          return comment
        }),
      ),
    "reviewComment.update": ({ id, text }: { id: string; text: string }) =>
      Effect.suspend(() => {
        const found = reviewComments.get(id)
        if (!found) return Effect.fail(new ReviewCommentNotFound({ id }))
        const comment = { ...found, text, updatedAt: tick() }
        reviewComments.set(id, comment)
        Effect.runSync(PubSub.publish(reviewCommentChanges, { _tag: "changed", comment }))
        return Effect.succeed(comment)
      }),
    "reviewComment.remove": ({ id }: { id: string }) =>
      Effect.sync(() => {
        const comment = reviewComments.get(id)
        if (comment) removeReviewComment(comment)
      }),
    "reviewComment.clear": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => reviewCommentsOf(sessionId).forEach(removeReviewComment)),
    "reviewComment.list": ({ sessionId }: { sessionId: string }) =>
      Effect.sync(() => reviewCommentsOf(sessionId)),
    "reviewComment.watch": ({ sessionId }: { sessionId: string }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(reviewCommentChanges), (subscription) =>
          Stream.fromIterable(
            reviewCommentsOf(sessionId).map((comment): ReviewCommentChange => ({
              _tag: "changed",
              comment,
            })),
          ).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter(
                  (change) =>
                    (change._tag === "changed" ? change.comment.sessionId : change.sessionId) ===
                    sessionId,
                ),
              ),
            ),
          ),
        ),
      ),
    "transcript.watchItems": ({ sessionId, before }: { sessionId: string; before: number }) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(pubsub)
          const page = yield* getItems({ sessionId, position: null, before, after: 0 })
          return Stream.make({ type: "page" as const, page }).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter(
                  (change) =>
                    (change.type === "upsert"
                      ? change.item.sessionId
                      : change.type === "delta"
                        ? change.sessionId
                        : sessionId) === sessionId,
                ),
              ),
            ),
          )
        }),
      ),
  })

  const calls = new Map<string, number>()
  const failingClient = Object.fromEntries(
    Object.entries(client).map(([rpc, call]) => [
      rpc,
      (...args: Array<unknown>) => {
        calls.set(rpc, (calls.get(rpc) ?? 0) + 1)
        const projectPath =
          rpc === "session.watch" || rpc === "session.list"
            ? (args[0] as { readonly projectPath?: string } | undefined)?.projectPath
            : undefined
        const run = () =>
          failing.delete(rpc) ||
          failingUntilRecovered.has(rpc) ||
          (projectPath !== undefined && failingSessionsFor.has(projectPath))
            ? /\.watch|searchText/.test(rpc)
              ? Stream.die(new Error(`${rpc} failed`))
              : Effect.die(new Error(`${rpc} failed`))
            : (call as (...a: Array<unknown>) => unknown)(...args)
        const held = holding.get(rpc)
        if (!held) return run()
        holding.delete(rpc)
        return Effect.promise(() => held).pipe(
          Effect.flatMap((ok) => {
            if (!ok) failing.add(rpc)
            return run() as Effect.Effect<unknown, unknown>
          }),
        )
      },
    ]),
  )

  const fake: FakeServer = {
    layer: Layer.effect(ServerClient)(
      Effect.gen(function* () {
        // Replies sent in the same tick arrive together, async: a client registers a call after sending it.
        // The server listens a tick after the layer is built, so early requests wait for it.
        let toServer: ((data: unknown) => void) | null = null
        const early: Array<unknown> = []
        let toClient: (data: unknown) => void = () => {}
        const outbox: Array<unknown> = []
        const serverLayer = RpcServer.layer(Rpcs, { disableFatalDefects: true }).pipe(
          Layer.provide(Rpcs.toLayer(failingClient as typeof client)),
          Layer.provide(
            layerProtocolMessagePort({
              onMessage: (handler) => {
                toServer = handler
                early.splice(0).forEach(handler)
              },
              postMessage: (data) => {
                if (outbox.push(data) === 1) {
                  queueMicrotask(() => outbox.splice(0).forEach((reply) => toClient(reply)))
                }
              },
            }),
          ),
        )
        yield* Layer.build(serverLayer)
        return yield* RpcClient.make(Rpcs).pipe(
          Effect.provide(
            layerClientProtocolMessagePort({
              onMessage: (handler) => void (toClient = handler),
              postMessage: (data) => (toServer ? toServer(data) : early.push(data)),
            }),
          ),
        )
      }),
    ),
    sessions,
    errorReports,
    userPlugins,
    builtinPlugins,
    addUserPlugin: (plugin) => void Effect.runSync(PubSub.publish(laterPlugins, plugin)),
    pluginFailures,
    pluginStatuses,
    projectPlugins,
    publishProjectPlugins,
    pluginTrusts,
    pluginsOnlyIn,
    publishPluginsOnlyIn,
    pluginSwitches,
    sentMessages,
    markedSeen,
    pickedFolders,
    worktrees,
    checkout,
    localChangesChoices,
    failListingWith: (gitMessage) => void (listingFailure = gitMessage),
    failWorktreeWith: (gitMessage) => void (worktreeFailure = gitMessage),
    branches,
    holdNextFetch: () => {
      let settle!: (ok: boolean) => void
      holdFetch = new Promise<boolean>((resolve) => (settle = resolve))
      return { release: () => settle(true), fail: () => settle(false) }
    },
    failCheckoutWith: (gitMessage) => void (checkoutFailure = gitMessage),
    pushItem: publish,
    pushChange: (change) => Effect.runSync(PubSub.publish(pubsub, change)),
    setProviderSessionId: (sessionId, providerSessionId) => {
      saveSession({ ...sessions.get(sessionId)!, providerSessionId })
    },
    setStatus: (sessionId, status, waitingFor) => {
      const session = sessions.get(sessionId)!
      saveSession({
        ...session,
        status,
        waitingFor: status === "waiting" ? (waitingFor ?? session.waitingFor) : null,
      })
    },
    failRelaunch: (sessionId, failure) =>
      void saveSession({ ...sessions.get(sessionId)!, relaunchFailure: failure }),
    seedItems: (sessionId, items) => itemsOf(sessionId).push(...items),
    seedFullToolCall: (sessionId, item) => void fullToolCalls.set(`${sessionId}\n${item.id}`, item),
    seedStoredImages: (images) => {
      for (const image of images) storedImages.set(image.id, { ...image, deleted: false })
    },
    taskOutputs,
    stoppedTasks,
    setBackgroundTasks: (sessionId, backgroundTasks) =>
      void saveSession({ ...sessions.get(sessionId)!, backgroundTasks }),
    moveSession: (sessionId, workingFolder) => {
      const session = sessions.get(sessionId)!
      saveSession({ ...session, workingFolder, inWorktree: workingFolder !== session.projectPath })
    },
    readPendingMessages: (sessionId) => readMessages(sessions.get(sessionId)!, true),
    holdNextSend: () => {
      let settle!: (ok: boolean) => void
      hold = { wait: new Promise<boolean>((resolve) => (settle = resolve)) }
      return { release: () => settle(true), fail: () => settle(false) }
    },
    holdNextReorder: () => {
      let settle!: (ok: boolean) => void
      holdReorder = { wait: new Promise<boolean>((resolve) => (settle = resolve)) }
      return { release: () => settle(true), fail: () => settle(false) }
    },
    openProject: (path) => void Effect.runSync(client["project.open"]({ path })),
    openTab: (sessionId) => void Effect.runSync(client["tab.open"]({ sessionId })),
    holdNextTabList: () => {
      let release!: () => void
      holdTabList = new Promise<void>((resolve) => (release = resolve))
      return { release }
    },
    tabOrder: (projectPath) => tabsOf(projectPath).map(tabKey),
    userSettings: () => userSettings.settings,
    projectDefaults,
    setUserSettings: (state) => {
      userSettings = state
      Effect.runSync(PubSub.publish(settingChanges, state))
    },
    setUserKeybindings: (state) => {
      userKeybindings = state
      Effect.runSync(PubSub.publish(keybindingChanges, state))
    },
    textSearches,
    failNextCall: (rpc) => void failing.add(rpc),
    failCalls: (rpc) => void failingUntilRecovered.add(rpc),
    recoverCalls: (rpc) => void failingUntilRecovered.delete(rpc),
    failSessionsOf: (projectPath) => void failingSessionsFor.add(projectPath),
    recoverSessionsOf: (projectPath) => void failingSessionsFor.delete(projectPath),
    untrustedProjects,
    workspaceFolders,
    callsOf: (rpc) => calls.get(rpc) ?? 0,
    holdNextCall: (rpc) => {
      let settle!: (ok: boolean) => void
      holding.set(rpc, new Promise<boolean>((resolve) => (settle = resolve)))
      return { release: () => settle(true), fail: () => settle(false) }
    },
    shell,
    onboarding,
    programs,
    folders,
    listedFolders,
    gitStatus,
    changes,
    diffs,
    committedChanges,
    baseBranches,
    committedDiffs,
    discardFailures,
    fileListings: () => fileListings,
    changeOnDisk: (workingFolder, paths) => {
      diskChangeCount++
      Effect.runSync(PubSub.publish(diskChanges, { workingFolder, change: { paths } }))
    },
    files,
    unwritable: false,
    browsableFolders: null,
    entryCalls,
    entryFailure: null,
    truncatedListing: false,
    agentCommands: null,
    pluginCommands,
    annotationRemovalFails: false,
    attachableFiles,
    holdNextRead: () => {
      let release!: () => void
      holdRead = new Promise<void>((resolve) => (release = resolve))
      return { release }
    },
    subViews,
    terminals,
    miniApps,
    languageServer,
  }
  return fake
}
