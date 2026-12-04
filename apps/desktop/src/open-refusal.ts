import { isSafeToOpenWithSystem } from "@ivin/contracts/safe-file"
import { stat } from "node:fs/promises"

export const openRefusal = async (path: string): Promise<string | null> => {
  // Any execute bit counts, whatever the extension: the system runs such a file.
  const executable = await stat(path).then(
    (entry) => (entry.mode & 0o111) !== 0,
    () => true,
  )
  return isSafeToOpenWithSystem(path) && !executable
    ? null
    : `Could not open ${path}: ivin only opens known safe file types with the system.`
}
