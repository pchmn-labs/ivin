import { FileRpcs } from "@ivin/contracts/file"
import { fileBrowseHandlers } from "./file-browse.ts"
import { fileContentHandlers } from "./file-content.ts"
import { fileEntryHandlers } from "./file-entry.ts"
import { fileGitHandlers } from "./file-git.ts"
import { fileControls, makeFileStore, type FileSessionInfo } from "./file-store.ts"

export interface FakeFileOptions {
  readonly sessions?: ReadonlyMap<string, FileSessionInfo>
}

export const fakeFileSlice = (options: FakeFileOptions = {}) => {
  const store = makeFileStore(options.sessions ?? new Map())
  const handlers = FileRpcs.of({
    ...fileBrowseHandlers(store),
    ...fileContentHandlers(store),
    ...fileEntryHandlers(store),
    ...fileGitHandlers(store),
  })
  return { group: FileRpcs, handlers, controls: fileControls(store) }
}
