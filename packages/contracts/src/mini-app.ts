import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { CallFailed, MethodDescriptions } from "./plugin.ts"
import { SessionNotFound, WorkingFolderDeleted } from "./session.ts"

export const MiniAppDisplay = Schema.Literals(["page", "window", "background"])
export type MiniAppDisplay = typeof MiniAppDisplay.Type

// One of the six project hues, by `--iv-project-hue-<n>`.
export const MiniAppAccent = Schema.Literals(["hue-0", "hue-1", "hue-2", "hue-3", "hue-4", "hue-5"])
export type MiniAppAccent = typeof MiniAppAccent.Type

// A `group.call` of app.json's `permissions`, which lists the calls by group: `{ "sessions": ["read"] }`.
export const MiniAppPermission = Schema.Literals([
  "notify.show",
  "composer.propose",
  "sessions.read",
  "sessions.send",
  "sessions.create",
  "tabs.read",
  "transcript.read",
  "annotations.read",
  "annotations.write",
  "approvals.request",
  "methods.call",
])
export type MiniAppPermission = typeof MiniAppPermission.Type

// `input`, the JSON schema of the command's arguments, makes it an agent tool.
export const MiniAppCommand = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  description: Schema.optionalKey(Schema.String),
  input: Schema.optionalKey(Schema.Json),
})
export type MiniAppCommand = typeof MiniAppCommand.Type

// `starting.restarts` counts the restarts after exits in the restart limit's window. `stopped`: no
// process, after a stop or before a start; only `miniApp.attach` sends it.
export const MiniAppRunState = Schema.Union([
  Schema.TaggedStruct("stopped", {}),
  Schema.TaggedStruct("installing", {}),
  Schema.TaggedStruct("starting", { restarts: Schema.Int }),
  Schema.TaggedStruct("running", { port: Schema.Int }),
  Schema.TaggedStruct("failed", { reason: Schema.String, restarts: Schema.Int }),
])
export type MiniAppRunState = typeof MiniAppRunState.Type

// A run is the mini-app's process from one folder. `sessionId` is set in edit mode: the run
// comes from that session's working folder and runs the manifest's `edit` command.
// `projectPath`: the project a user mini-app's run acts in; null for a project mini-app, and for a
// `background` user mini-app, which acts in every open project.
export const MiniAppRun = Schema.Struct({
  folder: Schema.String,
  projectPath: Schema.NullOr(Schema.String),
  sessionId: Schema.NullOr(Schema.String),
  state: MiniAppRunState,
})
export type MiniAppRun = typeof MiniAppRun.Type

// `new` and `changed` wait for the user's trust; a user mini-app is always `trusted`.
export const MiniAppTrust = Schema.Literals(["trusted", "new", "changed"])
export type MiniAppTrust = typeof MiniAppTrust.Type

// `id` is the mini-app's folder in the project's checkout or in `~/.ivin/apps/`; a run from a
// worktree is a run of the same mini-app from another folder. `hash` is what `miniApp.trust` trusts.
export const MiniApp = Schema.Struct({
  id: Schema.String,
  scope: Schema.Literals(["project", "user"]),
  projectPath: Schema.NullOr(Schema.String),
  name: Schema.String,
  description: Schema.String,
  icon: Schema.String,
  display: MiniAppDisplay,
  accent: Schema.NullOr(MiniAppAccent),
  permissions: Schema.Array(MiniAppPermission),
  // The protected methods `permissions.methods` lists beside `call`, by full id.
  methods: Schema.Array(Schema.String),
  methodDescriptions: Schema.optionalKey(MethodDescriptions),
  commands: Schema.Array(MiniAppCommand),
  hasEdit: Schema.Boolean,
  trust: MiniAppTrust,
  permissionsChanged: Schema.Boolean,
  hash: Schema.String,
  runs: Schema.Array(MiniAppRun),
})
export type MiniApp = typeof MiniApp.Type

// A folder under `.ivin/apps/` whose `app.json` is missing or breaks a rule; `message` says which.
export const InvalidMiniApp = Schema.Struct({ folder: Schema.String, message: Schema.String })
export type InvalidMiniApp = typeof InvalidMiniApp.Type

export const MiniApps = Schema.Struct({
  apps: Schema.Array(MiniApp),
  invalid: Schema.Array(InvalidMiniApp),
})
export type MiniApps = typeof MiniApps.Type

// `reset` replaces the whole output: the first event, and when the bounded buffer dropped lines.
export const MiniAppOutput = Schema.Union([
  Schema.TaggedStruct("reset", { data: Schema.String }),
  Schema.TaggedStruct("data", { data: Schema.String }),
])
export type MiniAppOutput = typeof MiniAppOutput.Type

export class MiniAppNotFound extends Schema.TaggedError<MiniAppNotFound>()("MiniAppNotFound", {
  appId: Schema.String,
}) {}

export class MiniAppNotTrusted extends Schema.TaggedError<MiniAppNotTrusted>()(
  "MiniAppNotTrusted",
  { appId: Schema.String },
) {}

// The run's folder has no copy of the mini-app, or the run asked for is not running.
export class MiniAppRunNotFound extends Schema.TaggedError<MiniAppRunNotFound>()(
  "MiniAppRunNotFound",
  { appId: Schema.String, folder: Schema.String },
) {}

// What the window shows a mini-app's page: every `--iv-*` token as the window computes it.
export const MiniAppTheme = Schema.Struct({
  tokens: Schema.Record(Schema.String, Schema.String),
  surface: Schema.Literals(["flat", "relief"]),
  colorScheme: Schema.Literals(["light", "dark"]),
})
export type MiniAppTheme = typeof MiniAppTheme.Type

// A declared command of a running mini-app, as an ivin command: `id` is `app.<folder name>.<command id>`.
// Two projects' mini-apps may give one id: `projectPath` (null for a `background` user mini-app) tells them apart.
export const MiniAppCommandEntry = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  appName: Schema.String,
  projectPath: Schema.NullOr(Schema.String),
})
export type MiniAppCommandEntry = typeof MiniAppCommandEntry.Type

// What a mini-app's channel asks of the window, its permission already checked.
export const MiniAppWindowRequest = Schema.Union([
  Schema.TaggedStruct("notify", { appName: Schema.String, message: Schema.String }),
  Schema.TaggedStruct("propose", {
    appName: Schema.String,
    sessionId: Schema.String,
    text: Schema.String,
  }),
])
export type MiniAppWindowRequest = typeof MiniAppWindowRequest.Type

// `folder` absent means the mini-app's own folder (the project's checkout, or `~/.ivin/apps/`).
// `projectPath`: the project of the tab that holds a user mini-app; ignored for a project mini-app.
const RunRef = {
  appId: Schema.String,
  folder: Schema.optionalKey(Schema.String),
  projectPath: Schema.optionalKey(Schema.String),
}

export const MiniAppRpcs = RpcGroup.make(
  // The mini-apps of the project (none when null) and of `~/.ivin/apps/`, with their runs.
  Rpc.make("miniApp.watch", {
    payload: { projectPath: Schema.NullOr(Schema.String) },
    success: MiniApps,
    stream: true,
  }),
  // Once, for the CLI: the mini-apps of the project whose checkout or session working folder holds
  // `folder`, and of `~/.ivin/apps/`.
  Rpc.make("miniApp.list", {
    payload: { folder: Schema.String },
    success: MiniApps,
  }),
  // Once, for `ivin app create`: the `.ivin/apps` folder of the project's checkout, or of the session's
  // working folder, that holds `folder`; null outside every project.
  Rpc.make("miniApp.appsFolder", {
    payload: { folder: Schema.String },
    success: Schema.NullOr(Schema.String),
  }),
  // Starts a run that lasts until `miniApp.stop` or ivin quits; a started run is left as it is.
  Rpc.make("miniApp.start", {
    payload: RunRef,
    success: MiniAppRun,
    error: Schema.Union([MiniAppNotFound, MiniAppNotTrusted, MiniAppRunNotFound]),
  }),
  // Without `folder`, stops every run of the mini-app; without `projectPath`, those of every project.
  Rpc.make("miniApp.stop", {
    payload: RunRef,
    error: MiniAppNotFound,
  }),
  Rpc.make("miniApp.restart", {
    payload: RunRef,
    success: MiniAppRun,
    error: Schema.Union([MiniAppNotFound, MiniAppNotTrusted, MiniAppRunNotFound]),
  }),
  // Holds the run while subscribed, starting it when subscribed: a `page` or `window` mini-app stops
  // a moment after its last holder ends, unless `miniApp.start` started it. Follows the run until
  // unsubscribed: a stop sends `stopped` without ending the stream, and a later start is followed.
  Rpc.make("miniApp.attach", {
    payload: RunRef,
    success: MiniAppRun,
    error: Schema.Union([MiniAppNotFound, MiniAppNotTrusted, MiniAppRunNotFound]),
    stream: true,
  }),
  // Follows the run's folder across stops and starts, with a `reset` for each new run.
  Rpc.make("miniApp.output", {
    payload: RunRef,
    success: MiniAppOutput,
    error: Schema.Union([MiniAppNotFound, MiniAppRunNotFound]),
    stream: true,
  }),
  // Trusts the content `hash` names, the one the user was shown; a later change asks again.
  Rpc.make("miniApp.trust", {
    payload: { appId: Schema.String, hash: Schema.String },
    error: MiniAppNotFound,
  }),
  // Runs `edit` from the session's working folder, which this trusts for the run.
  Rpc.make("miniApp.startEdit", {
    payload: { appId: Schema.String, sessionId: Schema.String },
    success: MiniAppRun,
    error: Schema.Union([
      MiniAppNotFound,
      MiniAppRunNotFound,
      SessionNotFound,
      WorkingFolderDeleted,
    ]),
  }),
  // The declared commands of the running mini-apps, again on each change.
  Rpc.make("miniApp.commands", {
    success: Schema.Array(MiniAppCommandEntry),
    stream: true,
  }),
  // Sends `command.run` on the mini-app's channel; fails after a timeout when it does not answer.
  // `projectPath` picks that project's mini-app when two projects' mini-apps give the same id.
  Rpc.make("miniApp.runCommand", {
    payload: {
      command: Schema.String,
      args: Schema.Json,
      projectPath: Schema.optionalKey(Schema.String),
    },
    success: Schema.Json,
    error: CallFailed,
  }),
  // For the window: what the mini-apps ask it to show, while subscribed.
  Rpc.make("miniApp.windowRequests", { success: MiniAppWindowRequest, stream: true }),
  // The window's theme, sent to every channel now and to each one that opens later.
  Rpc.make("miniApp.setTheme", { payload: { theme: MiniAppTheme } }),
)
