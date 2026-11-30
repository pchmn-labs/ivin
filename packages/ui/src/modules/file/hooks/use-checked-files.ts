import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext, useEffect } from "react"
import { AsyncResult } from "effect/reactivity"
import { askAboutFiles, checkedFilesOf } from "../atoms/checked-files.ts"
import { NOTHING_CHECKED, type CheckedFiles } from "../rules/file-link.ts"

export function useCheckedFiles(
  sessionId: string,
  workingFolder: string,
  paths: ReadonlyArray<string>,
): CheckedFiles {
  const registry = useContext(RegistryContext)
  const key = paths.join("\n")
  useEffect(() => {
    if (key !== "") askAboutFiles(registry, sessionId, workingFolder, key.split("\n"))
  }, [registry, sessionId, workingFolder, key])
  const result = useAtomValue(checkedFilesOf(sessionId, workingFolder))
  return AsyncResult.isSuccess(result) ? result.value : NOTHING_CHECKED
}
