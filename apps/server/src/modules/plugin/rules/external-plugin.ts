import { ExternalPluginSource } from "@ivin/contracts/plugin"
import * as Schema from "effect/Schema"

// A full commit id: `update` has nothing to move to.
export const isCommitRef = (ref: string | null) =>
  ref !== null && /^([0-9a-f]{40}|[0-9a-f]{64})$/i.test(ref)

// The name the reload machinery knows an external plugin's folder by.
export const externalPluginKey = (root: string, folderName: string) => `${root}/${folderName}`

// A folder of the repository, without leading or trailing slash; null when it leads out of it.
export const repositoryPath = (path: string): string | null => {
  const parts = path.split("/").filter((part) => part !== "" && part !== ".")
  if (parts.some((part) => part === ".." || part === ".git")) return null
  return parts.join("/")
}

export const readSource = (text: string | null): ExternalPluginSource | null => {
  if (text === null) return null
  try {
    const decoded = Schema.decodeUnknownOption(ExternalPluginSource)(JSON.parse(text))
    return decoded._tag === "Some" ? decoded.value : null
  } catch {
    return null
  }
}
