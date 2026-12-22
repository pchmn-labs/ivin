import type { ToolKind } from "@ivin/contracts/transcript"

export const AGY_TOOL_KINDS: Readonly<Record<string, ToolKind>> = {
  run_command: "command",
  read_file: "read",
  edit_file: "edit",
  write_file: "edit",
  search_web: "search",
  grep_search: "search",
  find_by_name: "search",
  list_dir: "search",
  invoke_subagent: "agent",
  run_workflow: "agent",
  update_steps: "todo",
}
