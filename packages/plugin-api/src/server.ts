import type {
  Annotation,
  AnnotationDataOf,
  AnnotationTarget,
  Json,
  Session,
  Tab,
  UtcDateTime,
} from "./types.ts"

// A normalised event of a session's transcript; its other fields depend on `type`.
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
}

export interface ExecResult {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number | null
}

export interface PollOptions {
  readonly every: number
}

export interface ServerContext {
  // Aborted when the plugin is deactivated.
  readonly signal: AbortSignal
  readonly transcript: {
    readonly onEvent: (handler: (session: Session, event: TranscriptEvent) => void) => void
    // The event as stored, with its whole output and input; undefined when the transcript no longer holds it.
    readonly getEvent: (eventId: string) => Promise<TranscriptEvent | undefined>
  }
  readonly sessions: {
    readonly onCreated: (handler: (session: Session) => void) => void
    // When its first user message is stored; fires along with that write's `onChanged`.
    readonly onStarted: (handler: (session: Session) => void) => void
    readonly onArchived: (handler: (session: Session) => void) => void
    readonly onRestored: (handler: (session: Session) => void) => void
    readonly onDeleted: (handler: (sessionId: string) => void) => void
    // `previous` is the session as last given to plugins; an archive, restore or delete fires only its own event.
    readonly onChanged: (handler: (session: Session, previous: Session) => void) => void
    // The sessions of every project, archived ones left out.
    readonly list: () => Promise<ReadonlyArray<Session>>
    readonly get: (sessionId: string) => Promise<Session | undefined>
  }
  // Selecting a tab fires neither.
  readonly tabs: {
    readonly onOpened: (handler: (tab: Tab) => void) => void
    // Once per tab, however it closed: its ×, a Close all, its project closing, its session archived or deleted.
    readonly onClosed: (handler: (tab: Tab) => void) => void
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
  // Kept per plugin across restarts.
  readonly storage: {
    readonly get: (key: string) => Promise<Json | undefined>
    readonly set: (key: string, value: Json) => Promise<void>
  }
  // The plugin's own folder, `<ivin home>/data/<plugin id>/`, for data too big for `storage`. It exists before `activate`, only the user can read it, and ivin deletes it when the user removes the plugin.
  readonly dataDir: string
  readonly commands: {
    // An id with no dot is registered as `<plugin id>.<id>`, the id another plugin, the UI half and `ivin run` run it by.
    // `description` says what it takes and returns, for `ivin plugin commands`.
    readonly register: (
      id: string,
      handler: (args: Json) => Json | Promise<Json | void> | void,
      options?: { readonly description?: string },
    ) => void
    // A command with its result; an id with no dot is this plugin's own. `R` is what the caller expects, not checked.
    readonly run: <R = Json>(id: string, args?: Json) => Promise<R>
  }
  // The settings the plugin's manifest declares.
  readonly settings: {
    // `T` is what the caller expects, not checked.
    readonly get: <T extends Json = Json>(key: string) => Promise<T | undefined>
    readonly onChange: (handler: (key: string, value: Json) => void) => void
  }
  // Rejects with a message that starts with `Working folder not found:` when `cwd` does not exist.
  readonly exec: (
    program: string,
    args: ReadonlyArray<string>,
    options?: ExecOptions,
  ) => Promise<ExecResult>
  // Made by the server, to a host the manifest's `permissions.fetch` declares, also after each redirect.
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

export { roleOf, type AnnotationRole } from "./annotation-role.ts"
export type {
  Annotation,
  AnnotationTarget,
  IssueAnnotationData,
  Json,
  PageTab,
  PrAnnotationData,
  Session,
  SessionTab,
  Tab,
} from "./types.ts"
