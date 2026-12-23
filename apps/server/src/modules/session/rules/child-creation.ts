import { harnessName } from "@ivin/contracts/harness"
import type {
  ChildWorkingFolder,
  Harness,
  HarnessRunOptions,
  RunOptions,
  Session,
} from "@ivin/contracts/session"
import type { PluginApproval } from "@ivin/contracts/transcript"
import { nameOf } from "./run-options.ts"

// Every session below `parentId`, so a child's own children count as its parent's family.
export const descendantsOf = (
  sessions: ReadonlyArray<Pick<Session, "id" | "parentSessionId">>,
  parentId: string,
): ReadonlySet<string> => {
  const found = new Set<string>()
  const add = (id: string) => {
    for (const session of sessions) {
      if (session.parentSessionId !== id || found.has(session.id)) continue
      found.add(session.id)
      add(session.id)
    }
  }
  add(parentId)
  return found
}

const folderLine = (choice: ChildWorkingFolder, parentFolder: string) =>
  choice.kind === "parent"
    ? `${parentFolder} (this session's)`
    : choice.from === "parent_commit"
      ? "a new worktree, from this session's last commit"
      : "a new worktree, from the default branch"

export interface ChildCreation {
  readonly harness: Harness
  readonly offered: HarnessRunOptions
  readonly options: RunOptions
  readonly workingFolder: ChildWorkingFolder
  readonly parentFolder: string
  readonly text: string
}

export const creationApproval = (
  { harness, offered, options, workingFolder, parentFolder, text }: ChildCreation,
  // Why it asks even when the settings allow it; then "Always allow" would change nothing.
  { note, offerAlways }: { readonly note: string | null; readonly offerAlways: boolean },
): PluginApproval => {
  const efforts = offered.model.values.find(({ value }) => value === options.model)?.efforts
  return {
    plugin: "ivin",
    title: "Create a child session",
    detail: [
      ...(note === null ? [] : [note, ""]),
      `Agent: ${harnessName(harness)}`,
      `Model: ${nameOf(offered, "model", options.model)}`,
      ...(efforts?.length === 0 ? [] : [`Effort: ${nameOf(offered, "effort", options.effort)}`]),
      `Permission mode: ${nameOf(offered, "permissionMode", options.permissionMode)}`,
      `Working folder: ${folderLine(workingFolder, parentFolder)}`,
      "",
      text,
    ].join("\n"),
    choices: [
      { id: "allow", label: "Allow" },
      ...(offerAlways ? [{ id: "always", label: "Always allow" }] : []),
      { id: "deny", label: "Deny", deny: true },
    ],
  }
}
