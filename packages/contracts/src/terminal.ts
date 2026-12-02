import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { PathOutsideWorkingFolder } from "./file.ts"
import { ProjectNotTrusted } from "./project.ts"
import { SessionNotFound, WorkingFolderDeleted } from "./session.ts"

// `exited`: the shell ended, `code` null when a signal ended it. `failed`: the shell never started;
// why is in the server's log.
export const TerminalState = Schema.Union([
  Schema.TaggedStruct("running", {}),
  Schema.TaggedStruct("exited", { code: Schema.NullOr(Schema.Number) }),
  Schema.TaggedStruct("failed", { shell: Schema.String }),
])
export type TerminalState = typeof TerminalState.Type

// `folder` is the one it opened in, kept after a `cd`. `title` is the user's name for it, else the
// foreground process. `busy`: a process other than the shell runs in the foreground.
export const Terminal = Schema.Struct({
  id: Schema.String,
  sessionId: Schema.String,
  projectPath: Schema.String,
  folder: Schema.String,
  title: Schema.String,
  renamed: Schema.Boolean,
  busy: Schema.Boolean,
  state: TerminalState,
})
export type Terminal = typeof Terminal.Type

// `reset` replaces what the screen shows: the first event, after a restart, and in place of the
// chunks a client too slow to read them would have queued.
export const TerminalOutput = Schema.Union([
  Schema.TaggedStruct("reset", { data: Schema.String }),
  Schema.TaggedStruct("data", { data: Schema.String }),
])
export type TerminalOutput = typeof TerminalOutput.Type

export class TerminalNotFound extends Schema.TaggedError<TerminalNotFound>()("TerminalNotFound", {
  terminalId: Schema.String,
}) {}

// `path` as the client sent it, relative to the session's working folder; it is no folder, or gone.
export class TerminalFolderNotFound extends Schema.TaggedError<TerminalFolderNotFound>()(
  "TerminalFolderNotFound",
  { sessionId: Schema.String, path: Schema.String },
) {}

const TerminalSize = { cols: Schema.Int, rows: Schema.Int }

export const TerminalRpcs = RpcGroup.make(
  // Starts the user's login shell in the session's working folder, or in `folder` inside it
  // (relative; `..` and a symlink out of the working folder are refused). A shell that cannot start
  // turns the terminal `failed` a moment later, through `terminal.watch`.
  Rpc.make("terminal.open", {
    payload: {
      sessionId: Schema.String,
      folder: Schema.optionalKey(Schema.String),
      ...TerminalSize,
    },
    success: Terminal,
    error: Schema.Union([
      SessionNotFound,
      WorkingFolderDeleted,
      ProjectNotTrusted,
      PathOutsideWorkingFolder,
      TerminalFolderNotFound,
    ]),
  }),
  // Starts a new shell in an exited or failed terminal's folder; a running one is left as it is.
  Rpc.make("terminal.restart", {
    payload: { terminalId: Schema.String, ...TerminalSize },
    success: Terminal,
    error: TerminalNotFound,
  }),
  Rpc.make("terminal.write", {
    payload: { terminalId: Schema.String, data: Schema.String },
    error: TerminalNotFound,
  }),
  Rpc.make("terminal.resize", {
    payload: { terminalId: Schema.String, ...TerminalSize },
    error: TerminalNotFound,
  }),
  // `title` null gives the terminal back the foreground process's name.
  Rpc.make("terminal.rename", {
    payload: { terminalId: Schema.String, title: Schema.NullOr(Schema.String) },
    success: Terminal,
    error: TerminalNotFound,
  }),
  // Ends the shell and what runs in it, and forgets the terminal; an unknown id is already closed.
  Rpc.make("terminal.close", { payload: { terminalId: Schema.String } }),
  // The session's terminals in the order they were opened, again after each change.
  Rpc.make("terminal.watch", {
    payload: { sessionId: Schema.String },
    success: Schema.Array(Terminal),
    stream: true,
  }),
  Rpc.make("terminal.output", {
    payload: { terminalId: Schema.String },
    success: TerminalOutput,
    error: TerminalNotFound,
    stream: true,
  }),
)
