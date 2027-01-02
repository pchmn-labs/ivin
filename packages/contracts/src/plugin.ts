import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { ProjectNotFound } from "./project.ts"
import { PluginFetchFailed, PluginFetchRequest, PluginFetchResponse } from "./plugin-fetch.ts"

// The app's own instances, which a plugin's bundle reads from `HOST_MODULES_GLOBAL` on `globalThis`.
export const HOST_MODULES = [
  "react",
  "react/jsx-runtime",
  "react-dom",
  "@ivin/plugin-api/ui",
  "@ivin/plugin-api/editor",
] as const
export type HostModule = (typeof HOST_MODULES)[number]
export const HOST_MODULES_GLOBAL = "__ivinHostModules"

// The plugin host's own instances, which a server half's bundle reads from `HOST_MODULES_GLOBAL`.
export const SERVER_HOST_MODULES = ["@ivin/plugin-api/server"] as const

// The first part of every slot name the app declares, which no plugin id may take.
export const HOST_SLOT_PREFIXES = [
  "sidebar",
  "tabBar",
  "session",
  "transcript",
  "composer",
  "window",
  "settings",
  "onboarding",
] as const

export const ViewPlacement = Schema.Literals([
  "subView",
  "side",
  "sheet",
  "dialog",
  "page",
  "window",
])
export type ViewPlacement = typeof ViewPlacement.Type

// A view opens either for a session or outside any; its placements are all of one side.
export const isOutsideSession = (placement: ViewPlacement) =>
  placement === "page" || placement === "window"

// A view a plugin's manifest declares under `ivin.views`.
export const ViewDeclaration = Schema.Struct({
  name: Schema.String,
  title: Schema.String,
  icon: Schema.String,
  placements: Schema.Array(ViewPlacement),
  defaultPlacement: ViewPlacement,
  // A sub-view, a view of the side column or a `page` tab that is not restored is dropped when the server starts.
  restore: Schema.Boolean,
})
export type ViewDeclaration = typeof ViewDeclaration.Type

export const placementSettingKey = (view: string) => `${view}.placement`

// The user's setting, then the caller's, then the default; each only if it is one of the view's placements.
export const resolvePlacement = (
  declaration: Pick<ViewDeclaration, "placements" | "defaultPlacement">,
  setting: unknown,
  caller?: ViewPlacement,
): ViewPlacement => {
  const allowed = (placement: unknown): placement is ViewPlacement =>
    declaration.placements.some((candidate) => candidate === placement)
  if (allowed(setting)) return setting
  if (caller !== undefined && allowed(caller)) return caller
  return declaration.defaultPlacement
}

export const UserPlugin = Schema.Union([
  // `bundle` is the file name of the compiled UI half in ivin's plugin cache.
  Schema.TaggedStruct("compiled", {
    id: Schema.String,
    name: Schema.String,
    bundle: Schema.String,
    views: Schema.Array(ViewDeclaration),
    settingsSection: Schema.optionalKey(Schema.String),
    icon: Schema.optionalKey(Schema.String),
    slots: Schema.optionalKey(Schema.Array(Schema.String)),
    // The text of the stylesheet `ivin.style` names.
    style: Schema.optionalKey(Schema.String),
  }),
  Schema.TaggedStruct("failed", { id: Schema.String, reason: Schema.String }),
  // The plugin is gone from the window: disabled, deleted, or no longer trusted.
  Schema.TaggedStruct("removed", { id: Schema.String }),
])
export type UserPlugin = typeof UserPlugin.Type

// A file of a project plugin against the version the user trusted; every file of a plugin never trusted is `A`.
export const PluginFileChange = Schema.Struct({
  path: Schema.String,
  status: Schema.Literals(["A", "M", "D"]),
})
export type PluginFileChange = typeof PluginFileChange.Type

// The `ctx` calls a manifest declares under `ivin.permissions`.
export const PluginPermissions = Schema.Struct({
  harness: Schema.Array(Schema.String),
  exec: Schema.Array(Schema.String),
  fetch: Schema.Array(Schema.String),
  sessions: Schema.Array(Schema.String),
  // The protected methods of other plugins, by full id.
  methods: Schema.Array(Schema.String),
})
export type PluginPermissions = typeof PluginPermissions.Type

// What the protected methods a manifest lists do, by full id; one whose plugin is missing has no entry.
export const MethodDescriptions = Schema.Record(Schema.String, Schema.String)
export type MethodDescriptions = typeof MethodDescriptions.Type

export const ProjectPluginState = Schema.Literals(["new", "changed", "trusted"])
export type ProjectPluginState = typeof ProjectPluginState.Type

// A plugin found in a trusted project's `.ivin/plugins/`.
export const ProjectPlugin = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  // `new`: never trusted, not running. `changed`: the trusted version runs, the files on disk wait for trust. `trusted`: the files on disk run.
  state: ProjectPluginState,
  // The hash of the files on disk, to hand back to `plugin.trust`.
  hash: Schema.String,
  files: Schema.Array(PluginFileChange),
  // Unified diff of the changed text files against the trusted version; empty for a new plugin.
  diff: Schema.String,
  // The manifest's permissions differ from the trusted version's: full trust does not cover this change.
  permissionsChanged: Schema.Boolean,
  permissions: PluginPermissions,
  methodDescriptions: Schema.optionalKey(MethodDescriptions),
  // A server half runs Node code, which its permissions do not limit.
  hasServer: Schema.Boolean,
  agentInstructions: Schema.optionalKey(Schema.String),
})
export type ProjectPlugin = typeof ProjectPlugin.Type

// A change that ran without a question because the project has full trust.
export const ProjectPluginChange = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  hash: Schema.String,
  // Epoch milliseconds.
  at: Schema.Number,
  isNew: Schema.Boolean,
  files: Schema.Array(PluginFileChange),
  diff: Schema.String,
  seen: Schema.Boolean,
})
export type ProjectPluginChange = typeof ProjectPluginChange.Type

// Where an external plugin was installed from; `path` and `ref` are null when the install gave none.
export const ExternalPluginSource = Schema.Struct({
  url: Schema.String,
  path: Schema.NullOr(Schema.String),
  ref: Schema.NullOr(Schema.String),
  commit: Schema.String,
})
export type ExternalPluginSource = typeof ExternalPluginSource.Type

// An external plugin as a project plugin is shown, with where it came from; it has no full trust.
export const ExternalPlugin = Schema.Struct({
  ...ProjectPlugin.fields,
  source: ExternalPluginSource,
})
export type ExternalPlugin = typeof ExternalPlugin.Type

export const PluginInstallProblem = Schema.Literals([
  // git refused the url or the ref; `gitOutput` is what it said.
  "notFetched",
  "noFolder",
  "badRef",
  "noPlugin",
  "badManifest",
  "idOfBuiltin",
  "idOfUserPlugin",
  "idInstalled",
  // An update found another plugin at the recorded source.
  "idChanged",
  "noPluginsFolder",
])
export type PluginInstallProblem = typeof PluginInstallProblem.Type

// `reason` is worded for the CLI; the window writes its own message from `problem`.
export class PluginNotInstalled extends Schema.TaggedError<PluginNotInstalled>()(
  "PluginNotInstalled",
  {
    problem: PluginInstallProblem,
    reason: Schema.String,
    gitOutput: Schema.optional(Schema.String),
    // The id that is taken, or that the source now has.
    id: Schema.optional(Schema.String),
  },
) {}

// `pinned`: the source names a commit, so nothing was fetched.
export const ExternalPluginUpdate = Schema.Struct({
  id: Schema.String,
  outcome: Schema.Literals(["updated", "unchanged", "pinned"]),
  commit: Schema.String,
})
export type ExternalPluginUpdate = typeof ExternalPluginUpdate.Type

export const ProjectPlugins = Schema.Struct({
  // The project's folder.
  project: Schema.String,
  projectName: Schema.String,
  // Paths the window knows the project by when they differ from `project`, which is its real path.
  openAs: Schema.Array(Schema.String),
  fullTrust: Schema.Boolean,
  plugins: Schema.Array(ProjectPlugin),
  changes: Schema.Array(ProjectPluginChange),
})
export type ProjectPlugins = typeof ProjectPlugins.Type

// The content on disk is no longer the one the caller saw: read the state again.
export class PluginContentChanged extends Schema.TaggedError<PluginContentChanged>()(
  "PluginContentChanged",
  { id: Schema.String },
) {}

// Why the window starts with plugins off, shown once by the window.
export const StartupNotice = Schema.Union([
  Schema.TaggedStruct("safeForced", {}),
  Schema.TaggedStruct("safeAfterCrash", {}),
  // `plugins`: ids the window was reloaded without after it stopped answering.
  Schema.TaggedStruct("reloadedWithout", { plugins: Schema.Array(Schema.String) }),
])
export type StartupNotice = typeof StartupNotice.Type

export const PluginFailure = Schema.Struct({ id: Schema.String, reason: Schema.String })
export type PluginFailure = typeof PluginFailure.Type

// A plugin on only in these projects, by path; a plugin not listed is on in every project.
export const PluginOnlyIn = Schema.Struct({
  id: Schema.String,
  projects: Schema.Array(Schema.String),
})
export type PluginOnlyIn = typeof PluginOnlyIn.Type

// `project` null: no project is selected, where only a plugin on in every project shows.
export const isPluginOnIn = (
  onlyIn: ReadonlyArray<PluginOnlyIn>,
  id: string,
  project: string | null,
) => {
  const entry = onlyIn.find((item) => item.id === id)
  return entry === undefined || (project !== null && entry.projects.includes(project))
}

// A project plugin is on in the projects that ship it: the user picks no project for it.
export class PluginProjectsFixed extends Schema.TaggedError<PluginProjectsFixed>()(
  "PluginProjectsFixed",
  { id: Schema.String },
) {}

// Safe mode reads no pick, so it cannot change one.
export class PluginProjectsInSafeMode extends Schema.TaggedError<PluginProjectsInSafeMode>()(
  "PluginProjectsInSafeMode",
  { id: Schema.String },
) {}

export class PluginNotFound extends Schema.TaggedError<PluginNotFound>()("PluginNotFound", {
  id: Schema.String,
}) {}

// pnpm's own message, for the plugin's author.
export class PluginNotLocked extends Schema.TaggedError<PluginNotLocked>()("PluginNotLocked", {
  reason: Schema.String,
}) {}

export const PluginHalfState = Schema.Literals(["none", "active", "failed", "disabled"])
export type PluginHalfState = typeof PluginHalfState.Type

export const PluginSource = Schema.Literals(["builtin", "user", "project", "external"])
export type PluginSource = typeof PluginSource.Type

// The worker of the plugin host a server half runs in: one for the built-in plugins, one for the user and project plugins,
// and one alone for each user or project plugin in quarantine.
export const PluginGroup = Schema.Union([
  Schema.Literals(["builtin", "shared"]),
  Schema.TemplateLiteral(["quarantine:", Schema.String]),
])
export type PluginGroup = typeof PluginGroup.Type

export const PluginStatus = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  // One line saying what the plugin does; absent when its manifest gives none.
  description: Schema.optional(Schema.String),
  source: PluginSource,
  ui: PluginHalfState,
  server: PluginHalfState,
  // Absent when the plugin has no server half.
  group: Schema.optional(PluginGroup),
  // Why a project plugin does not run at all: it uses the id of a built-in or user plugin.
  refusal: Schema.optional(Schema.String),
  // Absolute path of a user plugin's folder; absent for the others.
  folder: Schema.optional(Schema.String),
  // The projects the plugin is on in; absent when it is on in every project.
  projects: Schema.optional(Schema.Array(Schema.String)),
  // True when the user turned it off everywhere.
  off: Schema.optional(Schema.Boolean),
  // Absent when its manifest cannot be read, or a project plugin is refused.
  permissions: Schema.optional(PluginPermissions),
  methodDescriptions: Schema.optionalKey(MethodDescriptions),
  // What the plugin tells agents about its tools; absent when it declares none.
  agentInstructions: Schema.optionalKey(Schema.String),
  // Where an external plugin was installed from; absent for the others.
  installedFrom: Schema.optional(ExternalPluginSource),
  // An external plugin whose files the user has not trusted yet: `new` runs nothing, `changed` runs the version trusted before.
  waitsForTrust: Schema.optional(Schema.Literals(["new", "changed"])),
})
export type PluginStatus = typeof PluginStatus.Type

export const PluginMethod = Schema.Struct({
  // The full id a caller gives, `<plugin id>.<name>`; a mini-app's agent tool has its command's id.
  method: Schema.String,
  plugin: Schema.String,
  // What the method does and returns, as its plugin wrote it; null when it gave none.
  description: Schema.NullOr(Schema.String),
  // The JSON schema of its arguments; absent when it declares none.
  args: Schema.optional(Schema.Json),
  agentTool: Schema.Boolean,
  // Its text in `ivin.protectedMethods`; set when only a plugin or a mini-app that lists it in its permissions can call it.
  protected: Schema.optionalKey(Schema.String),
})
export type PluginMethod = typeof PluginMethod.Type

// A component a UI half added to a slot, as the window shows it.
export const SlotContribution = Schema.Struct({
  slot: Schema.String,
  id: Schema.String,
  pluginId: Schema.String,
  order: Schema.Number,
  replaces: Schema.NullOr(Schema.String),
  tool: Schema.NullOr(Schema.String),
})
export type SlotContribution = typeof SlotContribution.Type

export const PluginSpecSlot = Schema.Struct({
  name: Schema.String,
  // The plugin that declares the slot; null for one the app draws.
  plugin: Schema.NullOr(Schema.String),
  // The props' type as the declaration writes it; null when the manifest lists the slot and no `declare module` types it.
  props: Schema.NullOr(Schema.String),
  // The comment above the declaration.
  doc: Schema.NullOr(Schema.String),
  // Null while no window is connected.
  contributions: Schema.NullOr(Schema.Array(SlotContribution)),
})
export type PluginSpecSlot = typeof PluginSpecSlot.Type

export const PluginSpec = Schema.Struct({
  plugins: Schema.Array(PluginStatus),
  slots: Schema.Array(PluginSpecSlot),
  methods: Schema.Array(PluginMethod),
  // Absolute paths of the `@ivin/plugin-api` declaration files; null when the server runs without plugins or cannot find them.
  types: Schema.NullOr(
    Schema.Struct({
      ui: Schema.String,
      hostContext: Schema.String,
      server: Schema.String,
      types: Schema.String,
      methods: Schema.String,
    }),
  ),
})
export type PluginSpec = typeof PluginSpec.Type

export const HostLog = Schema.Struct({ id: Schema.String, line: Schema.String })
export type HostLog = typeof HostLog.Type

// A plugin's method or a mini-app's command that gave no result.
export class CallFailed extends Schema.TaggedError<CallFailed>()("CallFailed", {
  // The method or the command called.
  id: Schema.String,
  // One of the plugin API's `MethodErrorCode`, or a code of the method's own.
  code: Schema.String,
  reason: Schema.String,
  details: Schema.optional(Schema.Json),
}) {}

export const callNotFound = (id: string) =>
  new CallFailed({ id, code: "not_found", reason: `No method or command has the id ${id}.` })

// The reason is the check's own message: a plugin whose tsconfig.json cannot be read.
export class PluginCheckFailed extends Schema.TaggedError<PluginCheckFailed>()(
  "PluginCheckFailed",
  { reason: Schema.String },
) {}

export class PluginNotCreated extends Schema.TaggedError<PluginNotCreated>()("PluginNotCreated", {
  reason: Schema.String,
}) {}

export const PluginRpcs = RpcGroup.make(
  // Each plugin as soon as it is compiled or failed: one whose dependencies install comes last.
  // The stream stays open: a plugin whose files change, or that `plugin.reload` names, comes again with its new bundle, which replaces the earlier entry with its id.
  Rpc.make("plugin.list", { success: UserPlugin, stream: true }),
  // The enabled plugins prebuilt with the app, all at once: the window starts once they are active.
  // The stream stays open: the whole list comes again when one of them is turned on or off.
  Rpc.make("plugin.listBuiltin", { success: Schema.Array(UserPlugin), stream: true }),
  Rpc.make("plugin.reportFailure", { payload: PluginFailure }),
  // The window's slot contributions, each time they change.
  Rpc.make("plugin.reportContributions", {
    payload: { contributions: Schema.Array(SlotContribution) },
  }),
  // `ivin plugin spec`: what a plugin can build on in the running app.
  Rpc.make("plugin.spec", { success: PluginSpec }),
  // Oldest first; empty when the plugin never failed.
  Rpc.make("plugin.readLog", {
    payload: { id: Schema.String },
    success: Schema.Array(Schema.String),
  }),
  Rpc.make("plugin.status", { success: Schema.Array(PluginStatus) }),
  // Turns a plugin off or on, also for the window and server half that run; kept across relaunches.
  // With `project`, only in that project; without, in every project.
  Rpc.make("plugin.setEnabled", {
    payload: {
      id: Schema.String,
      enabled: Schema.Boolean,
      project: Schema.optional(Schema.String),
    },
    error: Schema.Union([
      PluginNotFound,
      PluginProjectsFixed,
      PluginProjectsInSafeMode,
      ProjectNotFound,
    ]),
  }),
  // Again on each change.
  Rpc.make("plugin.onlyIn", { success: Schema.Array(PluginOnlyIn), stream: true }),
  // The plugins of every trusted project, again on each change; empty list when no project ships one.
  Rpc.make("plugin.projectPlugins", { success: Schema.Array(ProjectPlugins), stream: true }),
  Rpc.make("plugin.trust", {
    payload: { project: Schema.String, id: Schema.String, hash: Schema.String },
    error: Schema.Union([PluginNotFound, PluginContentChanged]),
  }),
  Rpc.make("plugin.setFullTrust", {
    payload: { project: Schema.String, enabled: Schema.Boolean },
  }),
  Rpc.make("plugin.markChangesSeen", { payload: { project: Schema.String } }),
  // The external plugins, again on each change; the trust is given only through `plugin.trustExternal`, which the CLI cannot call.
  Rpc.make("plugin.externalPlugins", { success: Schema.Array(ExternalPlugin), stream: true }),
  Rpc.make("plugin.trustExternal", {
    payload: { id: Schema.String, hash: Schema.String },
    error: Schema.Union([PluginNotFound, PluginContentChanged]),
  }),
  // Clones the repository and installs the plugin it holds, waiting for the user's trust; returns its id.
  Rpc.make("plugin.install", {
    payload: {
      url: Schema.String,
      path: Schema.optional(Schema.String),
      ref: Schema.optional(Schema.String),
    },
    success: Schema.Struct({ id: Schema.String, name: Schema.String, commit: Schema.String }),
    error: PluginNotInstalled,
  }),
  Rpc.make("plugin.update", {
    payload: { id: Schema.String },
    success: ExternalPluginUpdate,
    error: Schema.Union([PluginNotFound, PluginNotInstalled]),
  }),
  Rpc.make("plugin.uninstall", { payload: { id: Schema.String }, error: PluginNotFound }),
  Rpc.make("plugin.lock", {
    payload: { id: Schema.String },
    error: Schema.Union([PluginNotFound, PluginNotLocked]),
  }),
  // The server halves' methods, sorted by id, and the mini-apps' agent tools.
  // With `sessionId`, a mini-app's tools only when that session's project can call them.
  Rpc.make("plugin.methods", {
    payload: { sessionId: Schema.optional(Schema.String) },
    success: Schema.Array(PluginMethod),
  }),
  // `ivin mcp`: ivin's instructions, then those of the plugins that give the session's agent a tool.
  Rpc.make("plugin.agentInstructions", {
    payload: { sessionId: Schema.String },
    success: Schema.String,
  }),
  // The window's `useCallMethod`; the CLI socket does not serve it, so its caller is the window.
  Rpc.make("plugin.callMethod", {
    payload: { method: Schema.String, args: Schema.Json },
    success: Schema.Json,
    error: CallFailed,
  }),
  // `ivin run`: any plugin's method or mini-app's command, with its result.
  Rpc.make("plugin.run", {
    payload: {
      method: Schema.String,
      args: Schema.Json,
      // The session whose terminal or agent ran the CLI.
      sessionId: Schema.optional(Schema.String),
    },
    success: Schema.Json,
    error: CallFailed,
  }),
  // `ivin mcp`: an agent tool called by the session's agent; no time limit, as it may wait on the user.
  Rpc.make("plugin.callTool", {
    payload: { method: Schema.String, args: Schema.Json, sessionId: Schema.String },
    success: Schema.Json,
    error: CallFailed,
  }),
  // A UI half's `ctx.fetch`, checked against its manifest's permissions.
  Rpc.make("plugin.fetch", {
    payload: { id: Schema.String, request: PluginFetchRequest },
    success: PluginFetchResponse,
    error: PluginFetchFailed,
  }),
  // Whether the window is on screen: `ctx.poll` pauses while it is not.
  Rpc.make("plugin.setWindowVisible", { payload: { visible: Schema.Boolean } }),
  // Compiles both halves again and swaps the running ones; the status is what the plugin reached.
  Rpc.make("plugin.reload", {
    payload: { id: Schema.String },
    success: PluginStatus,
    error: PluginNotFound,
  }),
  // One line per type error, `file(line,column): error TSxxxx: message`; empty when the plugin type-checks.
  Rpc.make("plugin.check", {
    payload: { id: Schema.String },
    success: Schema.Array(Schema.String),
    error: Schema.Union([PluginNotFound, PluginCheckFailed]),
  }),
  // The path of the new plugin's folder.
  Rpc.make("plugin.create", {
    payload: { id: Schema.String },
    success: Schema.String,
    error: PluginNotCreated,
  }),
)
export class PluginActivateFailed extends Schema.TaggedError<PluginActivateFailed>()(
  "PluginActivateFailed",
  { reason: Schema.String },
) {}

export class PluginHandlerFailed extends Schema.TaggedError<PluginHandlerFailed>()(
  "PluginHandlerFailed",
  {
    reason: Schema.String,
    // A failed method's; absent for any other handler.
    code: Schema.optional(Schema.String),
    details: Schema.optional(Schema.Json),
  },
) {}

// A `ctx` call a server half makes: the host asks, the server answers through `pluginHost.reply`.
export const HostCall = Schema.Struct({
  callId: Schema.Number,
  // The plugin whose code made the call.
  id: Schema.String,
  method: Schema.String,
  args: Schema.Json,
})
export type HostCall = typeof HostCall.Type

export const HostReply = Schema.Struct({
  callId: Schema.Number,
  failure: Schema.NullOr(
    Schema.Struct({
      message: Schema.String,
      // A failed `methods.call`'s; absent for any other call.
      code: Schema.optional(Schema.String),
      details: Schema.optional(Schema.Json),
    }),
  ),
  value: Schema.Json,
})
export type HostReply = typeof HostReply.Type

// What the server tells a plugin's half happened, or asks of it.
export const HostDispatch = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals(["event", "method", "beforeSpawn", "poll"]),
  payload: Schema.Json,
})
export type HostDispatch = typeof HostDispatch.Type

export const HostCulprit = Schema.Struct({
  id: Schema.String,
  // What started the code that ran, worded for the plugin's log: "the poll prs".
  activity: Schema.String,
})
export type HostCulprit = typeof HostCulprit.Type

export const HostGroupStopped = Schema.Struct({
  group: PluginGroup,
  // The plugin whose code held the worker when it ended, null when none did.
  culprit: Schema.NullOr(HostCulprit),
  reason: Schema.String,
})
export type HostGroupStopped = typeof HostGroupStopped.Type

// Spoken by the server to the plugin host over the host's own port; the host is the RPC server.
export const PluginHostRpcs = RpcGroup.make(
  // `file` is the compiled server half in ivin's plugin cache. `dataDir` is null where ivin has no home folder: the worker then uses a temporary one. The group's worker starts with its first plugin.
  Rpc.make("pluginHost.activate", {
    payload: {
      id: Schema.String,
      file: Schema.String,
      group: PluginGroup,
      dataDir: Schema.NullOr(Schema.String),
    },
    error: PluginActivateFailed,
  }),
  Rpc.make("pluginHost.deactivate", { payload: { id: Schema.String } }),
  // Answered by the group's worker: it goes unanswered while a plugin blocks it.
  Rpc.make("pluginHost.ping", { payload: { group: PluginGroup } }),
  // The plugin whose code holds the group's worker, null when no `ctx` call or callback of a plugin does.
  Rpc.make("pluginHost.culprit", {
    payload: { group: PluginGroup },
    success: Schema.NullOr(HostCulprit),
  }),
  // Ends the group's worker; unanswered while the worker is inside a synchronous native call.
  Rpc.make("pluginHost.restartGroup", { payload: { group: PluginGroup } }),
  // A worker that ended by itself: a plugin called `process.exit`, or it crashed.
  Rpc.make("pluginHost.stopped", { success: HostGroupStopped, stream: true }),
  // What the plugins' halves wrote to their console and what they threw, as it happens.
  Rpc.make("pluginHost.logs", { success: HostLog, stream: true }),
  Rpc.make("pluginHost.calls", { success: HostCall, stream: true }),
  Rpc.make("pluginHost.reply", { payload: { reply: HostReply } }),
  // The result of the plugin's handler; a failure is the handler's.
  Rpc.make("pluginHost.dispatch", {
    payload: HostDispatch,
    success: Schema.Json,
    error: PluginHandlerFailed,
  }),
)
