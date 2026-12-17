import {
  fileChangeHunksOf as hunksOfCall,
  fileChangeOf as summaryOfCall,
  type DiffHunks,
  type FileChangeCall,
  type ToolCallFileChange,
} from "@ivin/plugin-api/ui"

export type FileChange = ToolCallFileChange

interface CallLike extends FileChangeCall {
  // Sent by the server for a shortened call, so a closed row needs no input to show its counts.
  readonly fileChange?: ToolCallFileChange | null | undefined
}

export const fileChangeOf = (call: CallLike): FileChange | null =>
  call.fileChange !== undefined ? call.fileChange : summaryOfCall(call)

export const fileChangeHunksOf = (call: FileChangeCall): DiffHunks | null => hunksOfCall(call)

export const turnChanges = (calls: ReadonlyArray<CallLike>): FileChange[] => {
  const files = new Map<string, FileChange>()
  for (const call of calls) {
    const change = fileChangeOf(call)
    if (change === null) continue
    const known = files.get(change.path)
    files.set(
      change.path,
      known === undefined
        ? change
        : {
            path: change.path,
            added: known.added + change.added,
            removed: known.removed + change.removed,
            // The first call decides: a later one finds the file there.
            created: known.created,
          },
    )
  }
  return [...files.values()]
}
