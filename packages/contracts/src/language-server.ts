import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { SessionNotFound, WorkingFolderDeleted } from "./session.ts"

// `server`: the language server a file uses; `serverId` names it in the other RPCs, and `root` is the
// folder that holds its `node_modules`. `needs-typescript-7`: the repository declares TypeScript
// but has no tsgo installed. `none`: no tsgo applies, `untrusted`: the project is not trusted;
// neither is shown to the user.
export const LanguageServerResolution = Schema.Union([
  Schema.TaggedStruct("server", { serverId: Schema.String, root: Schema.String }),
  Schema.TaggedStruct("unavailable", {
    reason: Schema.Literals(["needs-typescript-7", "none", "untrusted"]),
  }),
])
export type LanguageServerResolution = typeof LanguageServerResolution.Type

// `message`: one JSON-RPC message of the language server, as text. `exited` ends the stream: the
// process is gone and the next `languageServer.messages` starts it again. `gave-up`: it exited 3 times in 5 minutes,
// so no process was started; `languageServer.resolve` of one of its files clears that.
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
    payload: { sessionId: Schema.String, workingFolder: Schema.String, path: Schema.String },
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
  // Writes one JSON-RPC message to a running process; dropped when none runs.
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
