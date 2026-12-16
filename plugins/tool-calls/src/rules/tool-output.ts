// OpenCode names its tools in lowercase; its file field is `filePath`, or `path` since it renamed bash to shell.
const FILE_FIELDS = ["file_path", "filePath", "path"]

const FILE_TOOLS = new Set(["Edit", "Write", "Read", "MultiEdit", "read", "edit", "write"])

const MAIN_FIELDS: Readonly<Record<string, readonly string[]>> = {
  Bash: ["command"],
  shell: ["command"],
  bash: ["command"],
  Grep: ["pattern"],
  Glob: ["pattern"],
  grep: ["pattern"],
  glob: ["pattern"],
  list: ["path"],
  WebFetch: ["url"],
  webfetch: ["url"],
  websearch: ["query"],
  codesearch: ["query"],
  Task: ["description"],
  Agent: ["description"],
  task: ["description"],
  subagent: ["description"],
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
