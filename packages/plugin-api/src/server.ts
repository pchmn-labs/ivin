import type { MethodArgs, MethodErrorCode, MethodParameters, MethodResult } from "./methods.ts"
import type {
  Annotation,
  AnnotationDataOf,
  AnnotationOf,
  AnnotationTarget,
  Json,
  Session,
  Tab,
  UtcDateTime,
} from "./types.ts"

// A normalised event of a session's transcript; its other fields depend on `type`.
// A `tool_call` has the `kind` of its tool, such as `edit` or `command`, as `ToolCallItem` does.
export interface TranscriptEvent {
  readonly type: string
  readonly id: string
  readonly sessionId: string
  readonly sequence: number
  readonly at: UtcDateTime
  readonly [field: string]: Json | UtcDateTime
}

export interface SpawnPatch {
  // Added to the agent's environment; a later plugin wins on the same name.
  readonly env?: { readonly [name: string]: string }
}

export interface ExecOptions {
  readonly cwd?: string
  // Added to the server's environment for this run only.
  readonly env?: { readonly [name: string]: string }
  // Milliseconds before the program is killed and the call rejects; 30 s when absent.
  readonly timeout?: number
  // Written to the program's standard input, which then closes.
  readonly input?: string
}

export interface ExecResult {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number | null
}

// Who called a method; a mini-app's `id` is the absolute path of its folder.
export type MethodCaller =
  | { readonly kind: "plugin"; readonly id: string }
  | { readonly kind: "miniApp"; readonly id: string }
  | { readonly kind: "window" }
  // `ivin run`; `sessionId` is the session it ran in, null outside any.
  | { readonly kind: "cli"; readonly sessionId: string | null }
  | { readonly kind: "agent"; readonly sessionId: string }

export interface MethodCall {
  readonly caller: MethodCaller
  // Aborted when the agent cancels the tool call, or its MCP server closes, while the handler runs.
  readonly signal: AbortSignal
}

export type MethodOptions = {
  // What it does and returns, for `ivin plugin methods` and the agent.
  readonly description?: string
} & (
  | {
      // The JSON Schema (draft 2020-12) of the arguments, checked before each call. Without it, the handler gets any JSON.
      // A call with no arguments counts as `{}` when its `type` is `object`.
      readonly args?: { readonly [key: string]: Json }
      readonly agentTool?: false
    }
  | {
      readonly args: { readonly [key: string]: Json }
      // The agent of every session may call it. A string result reaches the model as text, an `AgentToolResult` as is, anything else as JSON.
      readonly agentTool: true
    }
)

// `github.reference` is registered as `reference`; any name for a K that is no full id, as when the caller names no method.
type NameOf<K extends string> = K extends `${string}.${infer Name}` ? Name : string
type Returned<K extends string> =
  null extends MethodResult<K> ? MethodResult<K> | void : MethodResult<K>

// What a failed `ctx.methods.call` rejects with, and what a handler throws to fail with a code and JSON details of its own.
// ivin's codes are its own: a handler that throws one, or any other error, fails with `failed`.
export class MethodError extends Error {
  readonly code: MethodErrorCode | (string & {})
  readonly details: Json | undefined
  constructor(code: MethodErrorCode | (string & {}), message: string, details?: Json) {
    super(message)
    this.name = "MethodError"
    this.code = code
    this.details = details
  }
}

export interface ApprovalChoice {
  readonly id: string
  readonly label: string
  // The choice Escape picks; the transcript shows it as denied.
  readonly deny?: boolean
}

export type WorkingFolder =
  | { readonly kind: "checkout"; readonly path?: string }
  | { readonly kind: "new_worktree"; readonly folder?: string }
  | { readonly kind: "existing_worktree"; readonly path: string }

export interface ApprovalRequest {
  readonly title: string
  readonly detail?: string
  readonly choices: ReadonlyArray<ApprovalChoice>
}

export interface PollOptions {
  // In milliseconds; below 1000, ivin runs it every 1000.
  readonly every: number
}

export interface WebPageInfo {
  readonly key: string
  readonly url: string
  readonly title: string
  readonly sleeping: boolean
}

export interface WebPageConsoleMessage {
  readonly level: string
  readonly text: string
  readonly source: string
  readonly line: number
}

export interface WebPageDriveOptions {
  readonly allowedHosts: ReadonlyArray<string>
  // The session's `turn` the call belongs to: the page shows "Agent" until that turn ends, else only while the call runs.
  readonly agentTurn?: { readonly sessionId: string; readonly turn: number }
}

export interface WebPageNavigationResult {
  readonly url: string
  readonly title: string
  readonly redirectedTo?: string
}

export interface WebPageActionResult {
  readonly url: string
  readonly title: string
  readonly navigatedTo?: string
}

export interface WebPageSnapshotResult {
  readonly url: string
  readonly title: string
  readonly snapshot: string
}

export interface WebPageTextResult {
  readonly url: string
  readonly title: string
  readonly text: string
}

export interface WebPageScreenshotResult {
  readonly data: string
  readonly mimeType: "image/png"
}

export interface WebPageConsoleResult {
  readonly url: string
  readonly messages: ReadonlyArray<WebPageConsoleMessage>
}

export interface WebPageEvaluateResult {
  readonly url: string
  readonly result: Json
  readonly navigatedTo?: string
}

// Those of every plugin, mini-app and the CLI, on sessions and projects: `annotation.ns` says whose.
export interface AnnotationEvents<K extends string = string> {
  // Added, or its data changed; writing the same data again sends nothing. `previous` is null for a new one.
  readonly "annotation.changed": {
    readonly annotation: AnnotationOf<K>
    readonly previous: AnnotationOf<K> | null
  }
  // As it was. Deleting a session sends one per annotation it had.
  readonly "annotation.removed": { readonly annotation: AnnotationOf<K> }
}

// The events of `ctx.events.on`, each with the object its handler gets.
export interface PluginEvents extends AnnotationEvents {
  readonly "session.created": { readonly session: Session }
  // When its first user message is stored; comes along with that write's `session.changed`.
  readonly "session.started": { readonly session: Session }
  // `previous` is the session as last given to plugins; an archive, restore or delete sends only its own event.
  readonly "session.changed": { readonly session: Session; readonly previous: Session }
  readonly "session.archived": { readonly session: Session }
  readonly "session.restored": { readonly session: Session }
  readonly "session.deleted": { readonly sessionId: string }
  // Selecting a tab sends neither.
  readonly "tab.opened": { readonly tab: Tab }
  // Once per tab, however it closed: its ×, a Close all, its project closing, its session archived or deleted.
  readonly "tab.closed": { readonly tab: Tab }
  readonly "transcript.event": { readonly session: Session; readonly event: TranscriptEvent }
  // A setting the plugin's own manifest declares.
  readonly "setting.changed": { readonly key: string; readonly value: Json }
}

export interface ServerContext {
  // Aborted when the plugin is deactivated.
  readonly signal: AbortSignal
  readonly events: {
    // Returns a function that stops the handler. Events can be missed, while the plugin is off or when too many wait: read the exact state in `activate`.
    readonly on: {
      // Only the transcript events of that `type`; ivin sends the plugin no other.
      (
        name: "transcript.event",
        filter: { readonly type: string },
        handler: (event: PluginEvents["transcript.event"]) => void,
      ): () => void
      // Only the annotations of that `kind`; ivin sends the plugin no other.
      <E extends keyof AnnotationEvents, K extends string>(
        name: E,
        filter: { readonly kind: K },
        handler: (event: AnnotationEvents<K>[E]) => void,
      ): () => void
      <E extends keyof PluginEvents>(name: E, handler: (event: PluginEvents[E]) => void): () => void
    }
  }
  readonly transcript: {
    // The event as stored, with its whole output and input; undefined when the transcript no longer holds it.
    readonly getEvent: (eventId: string) => Promise<TranscriptEvent | undefined>
    // In transcript order, archived sessions included; rejects for a session that does not exist. The events are shortened as those of `transcript.event` are.
    // A page holds at most 100 events, fewer when they are large: only a null `next` says that it is the last.
    readonly listEvents: (
      sessionId: string,
      options?: {
        readonly type?: string
        // The `next` of the page before; null or absent for the first page.
        readonly after?: number | null
        readonly limit?: number
      },
    ) => Promise<{ readonly events: ReadonlyArray<TranscriptEvent>; readonly next: number | null }>
  }
  readonly sessions: {
    // The sessions of every project, archived ones left out.
    readonly list: () => Promise<ReadonlyArray<Session>>
    readonly get: (sessionId: string) => Promise<Session | undefined>
    // Waits behind a running turn, as a message from the composer does. Needs `permissions.sessions: ["send"]`.
    readonly send: (sessionId: string, text: string) => Promise<Session>
    // Opens the session's tab at the end of its project's bar without selecting it; resolves once the session exists, before its worktree is ready. `workingFolder` goes with `text`, its first message. Needs `permissions.sessions: ["create"]`.
    readonly create: (options: {
      readonly projectPath: string
      readonly text?: string
      readonly workingFolder?: WorkingFolder
    }) => Promise<Session>
  }
  // In the plugin's own namespace.
  readonly annotations: {
    readonly add: <K extends string>(
      target: AnnotationTarget,
      annotation: { readonly kind: K; readonly data: AnnotationDataOf<K> },
    ) => Promise<Annotation>
    readonly remove: (id: string) => Promise<void>
    readonly list: (target: AnnotationTarget, kind?: string) => Promise<ReadonlyArray<Annotation>>
    // Every plugin's and the CLI's annotations on the target, to read only.
    readonly listAll: (
      target: AnnotationTarget,
      kind?: string,
    ) => Promise<ReadonlyArray<Annotation>>
  }
  // Kept per plugin across restarts. `set` rejects a value over 1 MB, key included, or one that takes the plugin past 10 MB.
  readonly storage: {
    readonly get: (key: string) => Promise<Json | undefined>
    readonly set: (key: string, value: Json) => Promise<void>
  }
  // The plugin's own folder, `<ivin home>/data/<plugin id>/`, for data too big for `storage`. It exists before `activate`, only the user can read it, and ivin deletes it when the user removes the plugin.
  readonly dataDir: string
  // The functions plugins offer to each other, the window, mini-apps, `ivin run` and the agent.
  readonly methods: {
    // Registered as `<plugin id>.<name>`; `name` has no dot. Returns a function that unregisters it.
    // Name the method, as in `register<"github.reference">("reference", …)`, to type the handler from `PluginMethods`.
    readonly register: <K extends string = string>(
      name: NameOf<K>,
      options: MethodOptions,
      handler: (args: MethodArgs<K>, call: MethodCall) => Returned<K> | Promise<Returned<K>>,
    ) => () => void
    // By its full id, also for the plugin's own. The result is typed by `PluginMethods`, not checked. Rejects with a `MethodError`.
    readonly call: <K extends string>(
      id: K,
      ...args: MethodParameters<K>
    ) => Promise<MethodResult<K>>
  }
  readonly approvals: {
    // Shown in the session's transcript while its agent's turn or a background task runs; resolves with the id of the choice picked, or null when neither runs or the turn ends first.
    // Asked from an agent tool's handler, it also resolves with null when the agent cancels that call.
    // An answer that names no choice, such as Allow in the Working list, picks the first choice not marked `deny`: put the narrowest first.
    readonly request: (sessionId: string, request: ApprovalRequest) => Promise<string | null>
  }
  // The settings the plugin's manifest declares.
  readonly settings: {
    // `T` is what the caller expects, not checked.
    readonly get: <T extends Json = Json>(key: string) => Promise<T | undefined>
    readonly set: (key: string, value: Json) => Promise<void>
  }
  readonly views: {
    // Opens a sub-view in the session and pushes the update to the window.
    readonly open: (
      sessionId: string,
      view: string,
      params?: { readonly [key: string]: Json },
    ) => Promise<void>
  }
  readonly webPages: {
    readonly list: (prefix: string) => Promise<ReadonlyArray<WebPageInfo>>
    readonly open: (
      key: string,
      url: string,
      options?: WebPageDriveOptions & { readonly project?: string },
    ) => Promise<WebPageNavigationResult>
    readonly navigate: (
      key: string,
      url: string,
      options: WebPageDriveOptions,
    ) => Promise<WebPageNavigationResult>
    readonly close: (key: string) => Promise<void>
    readonly snapshot: (key: string, options: WebPageDriveOptions) => Promise<WebPageSnapshotResult>
    readonly readText: (key: string, options: WebPageDriveOptions) => Promise<WebPageTextResult>
    readonly screenshot: (
      key: string,
      options: WebPageDriveOptions,
    ) => Promise<WebPageScreenshotResult>
    readonly console: (key: string, options: WebPageDriveOptions) => Promise<WebPageConsoleResult>
    readonly click: (
      key: string,
      ref: string,
      options: WebPageDriveOptions,
    ) => Promise<WebPageActionResult>
    readonly type: (
      key: string,
      ref: string,
      text: string,
      options: WebPageDriveOptions & { readonly clear?: boolean; readonly submit?: boolean },
    ) => Promise<WebPageActionResult>
    readonly press: (
      key: string,
      keyName: string,
      options: WebPageDriveOptions & { readonly ref?: string },
    ) => Promise<WebPageActionResult>
    readonly evaluate: (
      key: string,
      expression: string,
      options: WebPageDriveOptions,
    ) => Promise<WebPageEvaluateResult>
  }
  // Rejects with a message that starts with `Working folder not found:` when `cwd` does not exist.
  readonly exec: (
    program: string,
    args: ReadonlyArray<string>,
    options?: ExecOptions,
  ) => Promise<ExecResult>
  // Made by the server, to a host the manifest's `permissions.fetch` declares, also after each redirect. Rejects a request body over 10 MB, a response body over 25 MB, or after 60 s.
  readonly fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
  // One run of `fn` per key across plugins, paused while the window is hidden, and run at once when the window shows again after 15 s; `fn` may return `{ every }` to change its interval. The returned function stops it.
  readonly poll: (
    key: string,
    fn: () => void | { readonly every: number } | Promise<void | { readonly every: number }>,
    options: PollOptions,
  ) => () => void
  readonly setInterval: (fn: () => void, ms: number) => void
  readonly harness: {
    readonly beforeSpawn: (
      handler: (spawn: {
        readonly sessionId: string
        readonly harness: Session["harness"]
      }) => SpawnPatch | Promise<SpawnPatch | void> | void,
    ) => void
  }
}

export type ServerPlugin = (ctx: ServerContext) => void | Promise<void>

export const defineServer = (activate: ServerPlugin): ServerPlugin => activate

// A star, so that `declare module "@ivin/plugin-api/server"` can augment `PluginMethods`.
export type * from "./methods.ts"
export { roleOf, type AnnotationRole } from "./annotation-role.ts"
export type {
  Annotation,
  AnnotationOf,
  AnnotationTarget,
  IssueAnnotationData,
  Json,
  PageTab,
  PrAnnotationData,
  Session,
  SessionTab,
  Tab,
  ThemeColor,
  ThemeFile,
  ThemeVariant,
} from "./types.ts"
