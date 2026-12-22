import type { ApprovalItem } from "./types.ts"

// OpenCode names its tools in lowercase; Antigravity uses snake_case names with PascalCase keys.
const FILE_FIELDS = ["file_path", "filePath", "path", "Path"]

const MAIN_FIELDS: Readonly<Record<string, readonly string[]>> = {
  Bash: ["command"],
  shell: ["command"],
  bash: ["command"],
  run_command: ["CommandLine"],
  Edit: FILE_FIELDS,
  Write: FILE_FIELDS,
  Read: FILE_FIELDS,
  MultiEdit: FILE_FIELDS,
  read: FILE_FIELDS,
  edit: FILE_FIELDS,
  write: FILE_FIELDS,
  read_file: FILE_FIELDS,
  edit_file: FILE_FIELDS,
  write_file: FILE_FIELDS,
  Grep: ["pattern"],
  Glob: ["pattern"],
  grep: ["pattern"],
  glob: ["pattern"],
  grep_search: ["Query", "pattern"],
  find_by_name: ["Pattern", "pattern"],
  list: ["path"],
  list_dir: ["DirectoryPath", "path"],
  WebFetch: ["url"],
  webfetch: ["url"],
  websearch: ["query"],
  search_web: ["query"],
  codesearch: ["query"],
  Task: ["description"],
  Agent: ["description"],
  task: ["description"],
  subagent: ["description"],
  invoke_subagent: ["Role", "Prompt"],
  run_workflow: ["Description"],
}

const SKILL_FIELDS: Readonly<Record<string, string>> = { Skill: "skill", skill: "id" }

// The tool argument a person reads first: the command, the path, the pattern.
export const formatToolInput = (name: string, input: unknown): string => {
  const keys = MAIN_FIELDS[name]
  const skillField = SKILL_FIELDS[name]
  if (typeof input === "object" && input !== null) {
    const fields = input as Record<string, unknown>
    // Older OpenCode names the skill in `name`.
    const skill = skillField === undefined ? undefined : (fields[skillField] ?? fields["name"])
    if (typeof skill === "string") return `/${skill.replace(/^\//, "")}`
    for (const key of keys ?? []) {
      const value = fields[key]
      if (typeof value === "string") return value
    }
  }
  return JSON.stringify(input, null, 2) ?? ""
}

// What an approval asks about: a plugin's title, or the agent's tool input.
export const approvalSubject = (item: ApprovalItem): string =>
  item.asked?.title ?? formatToolInput(item.name, item.input)
