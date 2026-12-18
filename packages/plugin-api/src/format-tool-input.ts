import type { ApprovalItem } from "./types.ts"

// OpenCode names its tools in lowercase; its file field is `filePath`, or `path` since it renamed bash to shell.
const FILE_FIELDS = ["file_path", "filePath", "path"]

const MAIN_FIELDS: Readonly<Record<string, readonly string[]>> = {
  Bash: ["command"],
  shell: ["command"],
  bash: ["command"],
  Edit: FILE_FIELDS,
  Write: FILE_FIELDS,
  Read: FILE_FIELDS,
  MultiEdit: FILE_FIELDS,
  read: FILE_FIELDS,
  edit: FILE_FIELDS,
  write: FILE_FIELDS,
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
