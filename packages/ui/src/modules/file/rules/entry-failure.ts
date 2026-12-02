import type { EntryNotChanged } from "@ivin/contracts/file"
import type { ActionFailure, EntryKind } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"
import { fileName } from "./file-name.ts"

export type EntryChange =
  | { readonly kind: "create"; readonly path: string; readonly entry: EntryKind }
  | { readonly kind: "move"; readonly from: string; readonly to: string }
  | { readonly kind: "copy"; readonly from: string; readonly to: string }

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")))

const verbOf = (change: EntryChange) => {
  if (change.kind === "create") return "create"
  if (change.kind === "copy") return "copy"
  return parentOf(change.from) === parentOf(change.to) ? "rename" : "move"
}

const subjectOf = (change: EntryChange) =>
  fileName(change.kind === "create" ? change.path : change.from)
const targetOf = (change: EntryChange) => (change.kind === "create" ? change.path : change.to)

const folderName = (path: string) => {
  const parent = parentOf(path)
  return parent === "" ? "the working folder" : `“${fileName(parent)}”`
}

export const entryFailure = (error: unknown, change: EntryChange): ActionFailure => {
  const verb = verbOf(change)
  const name = `“${subjectOf(change)}”`
  switch (errorTag(error)) {
    case "SessionNotFound":
      return {
        text: "This session no longer exists, so its files cannot change.",
        retryable: false,
      }
    case "WorkingFolderDeleted":
      return {
        text: "This session's working folder was deleted, so its files cannot change.",
        retryable: false,
      }
    case "PathOutsideWorkingFolder":
      return {
        text: `Couldn't ${verb} ${name}: it is outside this session's working folder.`,
        retryable: false,
      }
    case "EntryNotChanged":
      switch ((error as EntryNotChanged).reason) {
        case "exists":
          return {
            text: `“${fileName(targetOf(change))}” already exists in ${folderName(targetOf(change))}.`,
            retryable: false,
          }
        case "missing":
          return {
            text:
              change.kind === "create"
                ? `Couldn't create ${name}: the folder it goes in no longer exists.`
                : `Couldn't ${verb} ${name}: it, or the folder it goes in, no longer exists.`,
            retryable: false,
          }
        case "unwritable":
          return {
            text: `Couldn't ${verb} ${name}: ivin has no permission to write there.`,
            retryable: true,
          }
        case "invalid_name":
          return {
            text: `Couldn't ${verb} ${name}: a name cannot be empty or hold “/”.`,
            retryable: false,
          }
        case "into_itself":
          return { text: `Couldn't ${verb} ${name} into itself.`, retryable: false }
      }
      break
    default:
      break
  }
  return { text: `Couldn't ${verb} ${name}. Retry.`, retryable: true }
}
