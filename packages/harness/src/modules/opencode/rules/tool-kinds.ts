import type { ToolKind } from "@ivin/contracts/transcript"

export const OPENCODE_TOOL_KINDS: Readonly<Record<string, ToolKind>> = {
  shell: "command",
  bash: "command",
  read: "read",
  edit: "edit",
  write: "edit",
  patch: "edit",
  apply_patch: "edit",
  multiedit: "edit",
  grep: "search",
  glob: "search",
  list: "search",
  task: "agent",
  subagent: "agent",
  skill: "skill",
  todowrite: "todo",
}
