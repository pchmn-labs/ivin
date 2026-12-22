// OpenCode names its tools in lowercase; Antigravity uses snake_case names with PascalCase keys.
const FILE_FIELDS = ["file_path", "filePath", "path", "Path"]

const FILE_TOOLS = new Set([
  "Edit",
  "Write",
  "Read",
  "MultiEdit",
  "read",
  "edit",
  "write",
  "read_file",
  "edit_file",
  "write_file",
])

const MAIN_FIELDS: Readonly<Record<string, readonly string[]>> = {
  Bash: ["command"],
  shell: ["command"],
  bash: ["command"],
  run_command: ["CommandLine"],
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

const skillArgument = (skill: unknown, args: unknown): string | null => {
  if (typeof skill !== "string") return null
  const command = `/${skill.replace(/^\//, "")}`
  return typeof args === "string" && args !== "" ? `${command} ${args}` : command
}

const firstString = (fields: Record<string, unknown>, keys: readonly string[]) => {
  for (const key of keys) {
    const value = fields[key]
    if (typeof value === "string") return value
  }
  return null
}

export const mainArgument = (name: string, input: unknown): string | null => {
  if (typeof input !== "object" || input === null) return null
  const fields = input as Record<string, unknown>
  if (name === "Skill") return skillArgument(fields["skill"], fields["args"])
  if (name === "skill") return skillArgument(fields["id"] ?? fields["name"], undefined)
  const keys = FILE_TOOLS.has(name) ? FILE_FIELDS : MAIN_FIELDS[name]
  return keys === undefined ? null : firstString(fields, keys)
}

export const filePathArgument = (name: string, input: unknown): string | null =>
  FILE_TOOLS.has(name) ? mainArgument(name, input) : null

export const prettyInput = (input: unknown): string => JSON.stringify(input, null, 2) ?? ""
