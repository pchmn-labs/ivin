import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { SessionNotFound, WorkingFolderDeleted } from "./session.ts"

// `root` is the folder that holds the server's `node_modules`; `bundledVersion` is set when ivin's own
// TypeScript runs because the project has none; `none` and `untrusted` are not shown to the user.
export const LanguageServerResolution = Schema.Union([
  Schema.TaggedStruct("server", {
    serverId: Schema.String,
    root: Schema.String,
    bundledVersion: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("unavailable", {
    reason: Schema.Literals(["none", "untrusted"]),
  }),
])
export type LanguageServerResolution = typeof LanguageServerResolution.Type

// `exited` and `gave-up` end the stream; `gave-up` (3 exits in 5 minutes) clears on `languageServer.resolve`.
export const LanguageServerEvent = Schema.Union([
  Schema.TaggedStruct("message", { data: Schema.String }),
  Schema.TaggedStruct("exited", { reason: Schema.Literals(["idle", "evicted", "crashed"]) }),
  Schema.TaggedStruct("gave-up", {}),
])
export type LanguageServerEvent = typeof LanguageServerEvent.Type

export class LanguageServerNotFound extends Schema.TaggedError<LanguageServerNotFound>()(
  "LanguageServerNotFound",
  { serverId: Schema.String },
) {}

export const LanguageServerRpcs = RpcGroup.make(
  // Finds the language server of a file; starts nothing. Clears the restart limit of a server that gave up.
  Rpc.make("languageServer.resolve", {
    payload: { sessionId: Schema.String, path: Schema.String },
    success: LanguageServerResolution,
    error: Schema.Union([SessionNotFound, WorkingFolderDeleted]),
  }),
  // Starts the process if it is not running, then streams what it writes, until it exits.
  Rpc.make("languageServer.messages", {
    payload: { serverId: Schema.String },
    success: LanguageServerEvent,
    error: LanguageServerNotFound,
    stream: true,
  }),
  // Writes one JSON-RPC message, starting the process first when none runs; dropped once it gave up.
  Rpc.make("languageServer.send", {
    payload: { serverId: Schema.String, data: Schema.String },
    error: LanguageServerNotFound,
  }),
  // A file view of this server is on screen or not; `viewId` is the window's own name for the view.
  // The process stops 2 minutes after the last view goes off screen.
  Rpc.make("languageServer.show", {
    payload: { serverId: Schema.String, viewId: Schema.String, shown: Schema.Boolean },
    error: LanguageServerNotFound,
  }),
)
