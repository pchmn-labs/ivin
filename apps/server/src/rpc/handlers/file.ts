import { FileRpcs } from "@ivin/contracts/file"
import { Effect, Layer } from "effect"
import { layerFsFileEntries } from "../../modules/file/adapters/fs-file-entries.ts"
import { layerFsFileReader } from "../../modules/file/adapters/fs-file-reader.ts"
import { layerFsFileWriter } from "../../modules/file/adapters/fs-file-writer.ts"
import { layerFsFolderReader } from "../../modules/file/adapters/fs-folder-reader.ts"
import { layerFsFolderWatcher } from "../../modules/file/adapters/fs-folder-watcher.ts"
import { layerSignedFileUrls } from "../../modules/file/adapters/signed-file-urls.ts"
import { layerChangeFeed } from "../../modules/file/usecases/change-feed.ts"
import { copyEntry } from "../../modules/file/usecases/copy-entry.ts"
import { createFile } from "../../modules/file/usecases/create-file.ts"
import { createFolder } from "../../modules/file/usecases/create-folder.ts"
import { discardChanges } from "../../modules/file/usecases/discard-changes.ts"
import { fileExists } from "../../modules/file/usecases/file-exists.ts"
import { layerFileListPorts } from "../../modules/file/usecases/file-list-ports.ts"
import { listBrowsableFolders } from "../../modules/file/usecases/list-browsable-folders.ts"
import { listChanges } from "../../modules/file/usecases/list-changes.ts"
import {
  layerCommittedListings,
  listBaseBranches,
  listCommittedChanges,
} from "../../modules/file/usecases/list-committed-changes.ts"
import { listFiles } from "../../modules/file/usecases/list-files.ts"
import { listFolder } from "../../modules/file/usecases/list-folder.ts"
import { listOutsideFolder } from "../../modules/file/usecases/list-outside-folder.ts"
import { moveEntry } from "../../modules/file/usecases/move-entry.ts"
import { readCommittedDiff } from "../../modules/file/usecases/read-committed-diff.ts"
import { readDiff } from "../../modules/file/usecases/read-diff.ts"
import { readFile } from "../../modules/file/usecases/read-file.ts"
import { readGitStatus } from "../../modules/file/usecases/read-git-status.ts"
import { readOutsideFile } from "../../modules/file/usecases/read-outside-file.ts"
import { searchText } from "../../modules/file/usecases/search-text.ts"
import { layerSharedFolderWatch } from "../../modules/file/usecases/shared-folder-watch.ts"
import { watchFolder } from "../../modules/file/usecases/watch-folder.ts"
import { writeFile } from "../../modules/file/usecases/write-file.ts"
import { ProjectTabs } from "../../modules/project/usecases/project-tabs.ts"
import { ProjectTerminals } from "../../modules/project/usecases/project-terminals.ts"
import { SessionTabs } from "../../modules/session/usecases/session-tabs.ts"
import { SessionLanguageServers } from "../../modules/session/usecases/session-language-servers.ts"
import { SessionTerminals } from "../../modules/session/usecases/session-terminals.ts"
import { OpenTerminals } from "../../modules/worktree/usecases/open-terminals.ts"
import { logFailures } from "./log-failures.ts"
import { layerProjectServices } from "./project.ts"
import { layerSessionAdapters, layerSessionCore } from "./session.ts"
import { layerSettingServices } from "./setting.ts"
import { layerTranscriptNoopPorts } from "./transcript.ts"
import { layerWorktreeServices } from "./worktree.ts"

export const layerFileAdapters = Layer.mergeAll(
  layerFsFolderReader,
  layerFsFolderWatcher,
  layerFsFileReader,
  layerSignedFileUrls,
  layerFsFileWriter,
  layerFsFileEntries,
)

export const layerFileOnlyServices = layerFileListPorts.pipe(
  Layer.provideMerge(Layer.mergeAll(layerChangeFeed, layerCommittedListings)),
  Layer.provideMerge(layerSharedFolderWatch),
  Layer.provideMerge(layerFileAdapters),
)

const layerFileNoopOtherPorts = Layer.mergeAll(
  Layer.succeed(SessionLanguageServers)({ release: () => Effect.void }),
  Layer.succeed(SessionTabs)({
    remove: () => Effect.void,
    openAfterParent: () => Effect.void,
    openSessionIds: () => Effect.succeed([]),
  }),
  Layer.succeed(SessionTerminals)({
    closeAll: () => Effect.void,
    closeOutside: () => Effect.void,
  }),
  Layer.succeed(OpenTerminals)({ isOpenIn: () => Effect.succeed(false) }),
  Layer.succeed(ProjectTabs)({ closeAll: () => Effect.void }),
  Layer.succeed(ProjectTerminals)({ closeAll: () => Effect.void }),
  layerTranscriptNoopPorts,
)

export const layerFileServices = layerSessionCore().pipe(
  Layer.provideMerge(layerFileOnlyServices),
  Layer.provideMerge(
    Layer.mergeAll(
      layerSessionAdapters,
      layerWorktreeServices,
      layerSettingServices,
      layerFileNoopOtherPorts,
    ),
  ),
  Layer.provideMerge(layerProjectServices),
)

export const fileHandlers = FileRpcs.toLayer(
  logFailures(
    FileRpcs.of({
      "file.listFolder": ({ sessionId, path, folder }) => listFolder(sessionId, path, folder),
      "file.listOutsideFolder": ({ sessionId, path }) => listOutsideFolder(sessionId, path),
      "file.readFile": ({ sessionId, path, folder }) => readFile(sessionId, path, folder),
      "file.readOutsideFile": ({ sessionId, path }) => readOutsideFile(sessionId, path),
      "file.listBrowsableFolders": ({ sessionId }) => listBrowsableFolders(sessionId),
      "file.listFiles": ({ sessionId, folder, generation }) =>
        listFiles(sessionId, folder, generation),
      "file.exists": ({ sessionId, paths, folder }) => fileExists(sessionId, paths, folder),
      "file.gitStatus": ({ sessionId, folder }) => readGitStatus(sessionId, folder),
      "file.listChanges": ({ sessionId }) => listChanges(sessionId),
      "file.readDiff": ({ sessionId, path }) => readDiff(sessionId, path),
      "file.listCommittedChanges": ({ sessionId, base, bases }) =>
        listCommittedChanges(sessionId, base, bases),
      "file.listBaseBranches": ({ sessionId, repository }) =>
        listBaseBranches(sessionId, repository),
      "file.readCommittedDiff": ({ sessionId, path, base }) =>
        readCommittedDiff(sessionId, path, base),
      "file.discardChanges": ({ sessionId, paths }) => discardChanges(sessionId, paths),
      "file.watch": ({ sessionId, folder }) => watchFolder(sessionId, folder),
      "file.searchText": ({ sessionId, query, folder }) => searchText(sessionId, query, folder),
      "file.writeFile": ({ sessionId, path, text, expectedVersion, folder }) =>
        writeFile(sessionId, path, text, expectedVersion, folder),
      "file.createFile": ({ sessionId, path, folder }) => createFile(sessionId, path, folder),
      "file.createFolder": ({ sessionId, path, folder }) => createFolder(sessionId, path, folder),
      "file.moveEntry": ({ sessionId, from, to, folder }) => moveEntry(sessionId, from, to, folder),
      "file.copyEntry": ({ sessionId, from, to, folder }) => copyEntry(sessionId, from, to, folder),
    }),
  ),
)
