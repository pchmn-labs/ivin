import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { SessionNotFound, WorkingFolderDeleted } from "./session.ts"

export const FolderEntry = Schema.Struct({
  name: Schema.String,
  kind: Schema.Literals(["folder", "file"]),
  ignored: Schema.Boolean,
})
export type FolderEntry = typeof FolderEntry.Type

// `deleted`: tracked, and gone from the disk. A rename counts as `added` under its new path.
export const GitFileStatus = Schema.Literals([
  "modified",
  "added",
  "untracked",
  "deleted",
  "conflicted",
])
export type GitFileStatus = typeof GitFileStatus.Type

export const GitStatusEntry = Schema.Struct({ path: Schema.String, status: GitFileStatus })
export type GitStatusEntry = typeof GitStatusEntry.Type

export const FILE_LIST_LIMIT = 50_000

// The most paths one `file.exists` call answers for; the paths after them are dropped.
export const FILE_EXISTS_LIMIT = 500

export const ExistingPath = Schema.Struct({
  path: Schema.String,
  kind: Schema.Literals(["file", "folder"]),
})
export type ExistingPath = typeof ExistingPath.Type

// `truncated`: the working folder holds more than `FILE_LIST_LIMIT` files, and only that many are listed.
export const FileList = Schema.Struct({
  paths: Schema.Array(Schema.String),
  truncated: Schema.Boolean,
})
export type FileList = typeof FileList.Type

// `generation`: what the caller sends back with the next `file.listFiles`; absent when the server
// cannot tell later whether the files changed.
export const FileListed = Schema.Struct({
  _tag: Schema.Literal("listed"),
  ...FileList.fields,
  generation: Schema.optionalKey(Schema.String),
})
export type FileListed = typeof FileListed.Type

export const FileListUnchanged = Schema.Struct({ _tag: Schema.Literal("unchanged") })
export type FileListUnchanged = typeof FileListUnchanged.Type

// No paths: only git's own state changed, such as after a commit.
export const FolderChange = Schema.Struct({ paths: Schema.Array(Schema.String) })
export type FolderChange = typeof FolderChange.Type

// The watch of `folder` failed: no change in it reaches the stream any more. The raw error is in the server's log.
export const FolderWatchStopped = Schema.Struct({
  watchStopped: Schema.Literal(true),
  folder: Schema.String,
})
export type FolderWatchStopped = typeof FolderWatchStopped.Type

// `path` as the client sent it, relative to the session's working folder.
export class PathOutsideWorkingFolder extends Schema.TaggedError<PathOutsideWorkingFolder>()(
  "PathOutsideWorkingFolder",
  { sessionId: Schema.String, path: Schema.String },
) {}

// `folder` is no checkout or worktree that `file.listBrowsableFolders` lists for the session.
export class FolderNotBrowsable extends Schema.TaggedError<FolderNotBrowsable>()(
  "FolderNotBrowsable",
  { sessionId: Schema.String, folder: Schema.String },
) {}

// The project's checkout, one of its worktrees, or a workspace's working folder.
export const BrowsableFolder = Schema.Struct({
  path: Schema.String,
  // Null on a detached HEAD, or in a workspace's working folder whose worktrees differ.
  branch: Schema.NullOr(Schema.String),
})
export type BrowsableFolder = typeof BrowsableFolder.Type

// `missing`: the folder no longer exists, while the working folder does.
export class FolderNotListed extends Schema.TaggedError<FolderNotListed>()("FolderNotListed", {
  sessionId: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["missing", "unreadable"]),
}) {}

// `folder`: the absolute path of the folder listed, `..` resolved.
export const OutsideFolder = Schema.Struct({
  folder: Schema.String,
  entries: Schema.Array(FolderEntry),
})
export type OutsideFolder = typeof OutsideFolder.Type

export const FILE_SIZE_LIMIT = 2 * 1024 * 1024
export const IMAGE_SIZE_LIMIT = 10 * 1024 * 1024

// `version` identifies the bytes read, for `file.writeFile` to tell whether the file changed since.
// `image`: a raster image, told by its extension, at a URL the desktop app serves; an SVG reads as text.
export const FileContent = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("text"), text: Schema.String, version: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("image"),
    mimeType: Schema.String,
    url: Schema.String,
    size: Schema.Number,
    version: Schema.String,
  }),
  Schema.Struct({ kind: Schema.Literal("too_large"), size: Schema.Number, limit: Schema.Number }),
  Schema.Struct({ kind: Schema.Literal("binary") }),
])
export type FileContent = typeof FileContent.Type

// `missing`: no file at that path, or a folder, while the working folder exists.
export class FileNotRead extends Schema.TaggedError<FileNotRead>()("FileNotRead", {
  sessionId: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["missing", "unreadable"]),
}) {}

// The file on disk is no longer the version the write expected, or no longer exists.
export class FileChangedOnDisk extends Schema.TaggedError<FileChangedOnDisk>()(
  "FileChangedOnDisk",
  { sessionId: Schema.String, path: Schema.String },
) {}

// `missing`: its folder no longer exists, or the path is a folder.
export class FileNotWritten extends Schema.TaggedError<FileNotWritten>()("FileNotWritten", {
  sessionId: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["missing", "unwritable"]),
}) {}

// `missing`: the entry, or the folder it goes in, is gone. `path` as the client sent it.
export class EntryNotChanged extends Schema.TaggedError<EntryNotChanged>()("EntryNotChanged", {
  sessionId: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["exists", "missing", "unwritable", "invalid_name", "into_itself"]),
}) {}

// `renamed`: a rename git sees in the index; an unstaged one is a `deleted` and an `untracked` file.
// A conflicted file is `modified`.
export const ChangeStatus = Schema.Literals([
  "modified",
  "added",
  "deleted",
  "renamed",
  "untracked",
])
export type ChangeStatus = typeof ChangeStatus.Type

// `added` and `deleted` count lines, null for a binary or an untracked file.
export const Change = Schema.Struct({
  path: Schema.String,
  previousPath: Schema.NullOr(Schema.String),
  status: ChangeStatus,
  added: Schema.NullOr(Schema.Number),
  deleted: Schema.NullOr(Schema.Number),
})
export type Change = typeof Change.Type

export const ChangeList = Schema.Union([
  // `repositories`: in a working folder of several repositories, their folders' names, which
  // each change's path starts with; absent in a repository's own folder.
  Schema.Struct({
    kind: Schema.Literal("listed"),
    changes: Schema.Array(Change),
    repositories: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
  Schema.Struct({ kind: Schema.Literal("not_repository") }),
])
export type ChangeList = typeof ChangeList.Type

// Why a base was not compared with: the clone lacks it, or it shares no commit with the branch.
export const ReplacedBase = Schema.Struct({
  base: Schema.String,
  reason: Schema.Literals(["missing", "unrelated"]),
})
export type ReplacedBase = typeof ReplacedBase.Type

const CommittedListed = {
  kind: Schema.Literal("listed"),
  base: Schema.String,
  automatic: Schema.Struct({
    base: Schema.NullOr(Schema.String),
    pullRequest: Schema.optionalKey(Schema.String),
  }),
  replaced: Schema.optionalKey(ReplacedBase),
  changes: Schema.Array(Change),
}

const Unlisted = [
  Schema.Struct({ kind: Schema.Literal("no_origin") }),
  Schema.Struct({ kind: Schema.Literal("no_default_branch") }),
  Schema.Struct({ kind: Schema.Literal("no_merge_base") }),
] as const

// One repository of a working folder of several that lists its commits, with its paths as in the
// whole listing.
export const CommittedRepository = Schema.Struct({
  name: Schema.String,
  branch: Schema.NullOr(Schema.String),
  listing: Schema.Struct(CommittedListed),
})
export type CommittedRepository = typeof CommittedRepository.Type

// `automatic`: the base when none is asked for, with the URL of the pull request it comes from.
// `replaced`: the base that `base` stands in for.
export const CommittedChangeList = Schema.Union([
  Schema.Struct({
    ...CommittedListed,
    repositories: Schema.optionalKey(Schema.Array(CommittedRepository)),
  }),
  Schema.Struct({ kind: Schema.Literal("not_repository") }),
  ...Unlisted,
])
export type CommittedChangeList = typeof CommittedChangeList.Type

// `changed`: the part of the line that differs from the line it replaces or is replaced by.
export const DiffLine = Schema.Struct({
  kind: Schema.Literals(["context", "added", "deleted"]),
  text: Schema.String,
  oldLine: Schema.NullOr(Schema.Number),
  newLine: Schema.NullOr(Schema.Number),
  changed: Schema.NullOr(Schema.Tuple([Schema.Number, Schema.Number])),
})
export type DiffLine = typeof DiffLine.Type

export const DiffHunk = Schema.Struct({ header: Schema.String, lines: Schema.Array(DiffLine) })
export type DiffHunk = typeof DiffHunk.Type

export const DIFF_SIZE_LIMIT = 4 * 1024 * 1024

// `unchanged`: the file no longer differs from what it is compared with. `no_origin`,
// `no_default_branch` and `no_merge_base` only come from a committed diff.
export const FileDiff = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("text"),
    status: ChangeStatus,
    hunks: Schema.Array(DiffHunk),
    added: Schema.Number,
    deleted: Schema.Number,
  }),
  Schema.Struct({ kind: Schema.Literal("binary") }),
  Schema.Struct({ kind: Schema.Literal("too_large") }),
  Schema.Struct({ kind: Schema.Literal("unchanged") }),
  Schema.Struct({ kind: Schema.Literal("not_repository") }),
  Schema.Struct({ kind: Schema.Literal("no_origin") }),
  Schema.Struct({ kind: Schema.Literal("no_default_branch") }),
  Schema.Struct({ kind: Schema.Literal("no_merge_base") }),
])
export type FileDiff = typeof FileDiff.Type

// `gitMessage` is git's own output, which the user fixes the repository from.
export class GitFailed extends Schema.TaggedError<GitFailed>()("GitFailed", {
  sessionId: Schema.String,
  gitMessage: Schema.String,
}) {}

export const TEXT_SEARCH_LIMIT = 500

// `include` and `exclude`: globs; one with no `/` matches a name at any depth, and its folder's files.
// `ignored`: searches what git ignores too.
export const TextSearchQuery = Schema.Struct({
  text: Schema.String,
  matchCase: Schema.Boolean,
  wholeWord: Schema.Boolean,
  regex: Schema.Boolean,
  include: Schema.Array(Schema.String),
  exclude: Schema.Array(Schema.String),
  ignored: Schema.Boolean,
})
export type TextSearchQuery = typeof TextSearchQuery.Type

// `text`: the line, or a part of it around its first match when it is long, starting at the
// `offset`-th character. `matches`: each match's start and end in `text`.
export const TextSearchLine = Schema.Struct({
  line: Schema.Number,
  text: Schema.String,
  offset: Schema.Number,
  matches: Schema.Array(Schema.Tuple([Schema.Number, Schema.Number])),
})
export type TextSearchLine = typeof TextSearchLine.Type

export const TextSearchFile = Schema.Struct({
  path: Schema.String,
  lines: Schema.Array(TextSearchLine),
})
export type TextSearchFile = typeof TextSearchFile.Type

// `files`: the next files found, each whole. `done` ends the stream; `limited` when it stopped at
// `TEXT_SEARCH_LIMIT` matches.
export const TextSearchProgress = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("files"), files: Schema.Array(TextSearchFile) }),
  Schema.Struct({ kind: Schema.Literal("done"), limited: Schema.Boolean }),
])
export type TextSearchProgress = typeof TextSearchProgress.Type

// `gitMessage`: why git refused the regular expression.
export class InvalidSearchPattern extends Schema.TaggedError<InvalidSearchPattern>()(
  "InvalidSearchPattern",
  { sessionId: Schema.String, gitMessage: Schema.String },
) {}

const EntryErrors = Schema.Union([
  SessionNotFound,
  FolderNotBrowsable,
  WorkingFolderDeleted,
  PathOutsideWorkingFolder,
  EntryNotChanged,
])

export const FileRpcs = RpcGroup.make(
  // The folders the calls below may take as `folder`, to act there in place of the working folder.
  Rpc.make("file.listBrowsableFolders", {
    payload: { sessionId: Schema.String },
    success: Schema.Array(BrowsableFolder),
    error: Schema.Union([SessionNotFound, GitFailed]),
  }),
  // One level of a folder of the session's working folder, folders first; `path` is relative to
  // it, with `/` between names, and "" for the working folder itself. The `.git` folder is left out.
  Rpc.make("file.listFolder", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      path: Schema.String,
    },
    success: Schema.Array(FolderEntry),
    error: Schema.Union([
      FolderNotBrowsable,
      SessionNotFound,
      WorkingFolderDeleted,
      PathOutsideWorkingFolder,
      FolderNotListed,
    ]),
  }),
  // `path` is relative to the session's project folder (the first of several), such as `../sibling`.
  Rpc.make("file.listOutsideFolder", {
    payload: { sessionId: Schema.String, path: Schema.String },
    success: OutsideFolder,
    error: Schema.Union([SessionNotFound, FolderNotListed]),
  }),
  // `path` as in `file.listFolder`.
  Rpc.make("file.readFile", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      path: Schema.String,
    },
    success: FileContent,
    error: Schema.Union([
      FolderNotBrowsable,
      SessionNotFound,
      WorkingFolderDeleted,
      PathOutsideWorkingFolder,
      FileNotRead,
    ]),
  }),
  // An absolute path, read as `file.readFile` reads, with no working folder check. `missing` also
  // answers a relative path.
  Rpc.make("file.readOutsideFile", {
    payload: { sessionId: Schema.String, path: Schema.String },
    success: FileContent,
    error: Schema.Union([SessionNotFound, FileNotRead]),
  }),
  // The working folder's files that git does not ignore, as paths in the form of `file.listFolder`;
  // "unchanged" when `generation` is the one of the list the caller holds and no file was created or deleted since.
  Rpc.make("file.listFiles", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      generation: Schema.optionalKey(Schema.String),
    },
    success: Schema.Union([FileListed, FileListUnchanged]),
    error: Schema.Union([FolderNotBrowsable, SessionNotFound, WorkingFolderDeleted, GitFailed]),
  }),
  // The `paths` that name a file or folder of the working folder on disk, git-ignored or not, with
  // its kind; a missing path and one that leads out of the folder, through `..` or a symlink, are left out.
  Rpc.make("file.exists", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      paths: Schema.Array(Schema.String),
    },
    success: Schema.Array(ExistingPath),
    error: Schema.Union([FolderNotBrowsable, SessionNotFound, WorkingFolderDeleted]),
  }),
  // The changed files inside the working folder, with paths in the form of `file.listFolder`;
  // none outside a git repository.
  Rpc.make("file.gitStatus", {
    payload: { folder: Schema.optionalKey(Schema.String), sessionId: Schema.String },
    success: Schema.Array(GitStatusEntry),
    error: Schema.Union([FolderNotBrowsable, SessionNotFound, WorkingFolderDeleted, GitFailed]),
  }),
  // The working folder's uncommitted changes against HEAD, untracked files included, sorted by path,
  // with paths in the form of `file.listFolder`.
  Rpc.make("file.listChanges", {
    payload: { sessionId: Schema.String },
    success: ChangeList,
    error: Schema.Union([SessionNotFound, WorkingFolderDeleted, GitFailed]),
  }),
  // The uncommitted diff of one path `file.listChanges` lists, against HEAD.
  Rpc.make("file.readDiff", {
    payload: { sessionId: Schema.String, path: Schema.String },
    success: FileDiff,
    error: Schema.Union([
      SessionNotFound,
      WorkingFolderDeleted,
      PathOutsideWorkingFolder,
      GitFailed,
    ]),
  }),
  // What the branch's commits changed since its merge base with `base` (`origin/<name>`, or a
  // local branch's name), sorted by path, with paths as in `file.listChanges`. In a working folder
  // of several repositories, `bases` names a repository's own base, by its name.
  Rpc.make("file.listCommittedChanges", {
    payload: {
      sessionId: Schema.String,
      base: Schema.optionalKey(Schema.String),
      bases: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    },
    success: CommittedChangeList,
    error: Schema.Union([SessionNotFound, WorkingFolderDeleted, GitFailed]),
  }),
  // The branches a session's commits can be compared with, read with no fetch: origin's without
  // `origin/`, then the local ones. In a working folder of several repositories, those of
  // `repository`, or of any.
  Rpc.make("file.listBaseBranches", {
    payload: { sessionId: Schema.String, repository: Schema.optionalKey(Schema.String) },
    success: Schema.Struct({
      origin: Schema.Array(Schema.String),
      local: Schema.Array(Schema.String),
    }),
    error: Schema.Union([SessionNotFound, WorkingFolderDeleted, GitFailed]),
  }),
  // The diff of one path `file.listCommittedChanges` lists, from that merge base to HEAD.
  Rpc.make("file.readCommittedDiff", {
    payload: {
      sessionId: Schema.String,
      path: Schema.String,
      base: Schema.optionalKey(Schema.String),
    },
    success: FileDiff,
    error: Schema.Union([
      SessionNotFound,
      WorkingFolderDeleted,
      PathOutsideWorkingFolder,
      GitFailed,
    ]),
  }),
  // Restores each of `paths` that `file.listChanges` lists to HEAD, index included, or deletes it
  // when untracked or new; the others are left as they are. Paths as in `file.listFolder`.
  Rpc.make("file.discardChanges", {
    payload: { sessionId: Schema.String, paths: Schema.Array(Schema.String) },
    error: Schema.Union([
      SessionNotFound,
      WorkingFolderDeleted,
      PathOutsideWorkingFolder,
      GitFailed,
    ]),
  }),
  // The lines of the working folder's files that match `query`, files in path order, with paths
  // as in `file.listFolder`; binary files are skipped. Cancelling the stream stops the search.
  Rpc.make("file.searchText", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      query: TextSearchQuery,
    },
    success: TextSearchProgress,
    error: Schema.Union([
      FolderNotBrowsable,
      SessionNotFound,
      WorkingFolderDeleted,
      InvalidSearchPattern,
      GitFailed,
    ]),
    stream: true,
  }),
  // The paths created, changed or deleted on disk, a batch at a time; what git ignores is left out.
  Rpc.make("file.watch", {
    payload: { folder: Schema.optionalKey(Schema.String), sessionId: Schema.String },
    success: Schema.Union([FolderChange, FolderWatchStopped]),
    error: Schema.Union([FolderNotBrowsable, SessionNotFound, WorkingFolderDeleted]),
    stream: true,
  }),
  // `path` as in `file.listFolder`. `expectedVersion` is the version `file.readFile` returned;
  // null writes whatever is on disk now.
  Rpc.make("file.writeFile", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      path: Schema.String,
      text: Schema.String,
      expectedVersion: Schema.NullOr(Schema.String),
    },
    success: Schema.Struct({ version: Schema.String }),
    error: Schema.Union([
      FolderNotBrowsable,
      SessionNotFound,
      WorkingFolderDeleted,
      PathOutsideWorkingFolder,
      FileChangedOnDisk,
      FileNotWritten,
    ]),
  }),
  // The four calls below take paths as in `file.listFolder`, refuse the working folder itself, and
  // change nothing when the target exists.
  Rpc.make("file.createFile", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      path: Schema.String,
    },
    error: EntryErrors,
  }),
  Rpc.make("file.createFolder", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      path: Schema.String,
    },
    error: EntryErrors,
  }),
  // Renames and moves a file or folder; a symlink moves as itself.
  Rpc.make("file.moveEntry", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      from: Schema.String,
      to: Schema.String,
    },
    error: EntryErrors,
  }),
  // Copies a file or folder with what is in it; a symlink is copied as itself.
  Rpc.make("file.copyEntry", {
    payload: {
      folder: Schema.optionalKey(Schema.String),
      sessionId: Schema.String,
      from: Schema.String,
      to: Schema.String,
    },
    error: EntryErrors,
  }),
)
