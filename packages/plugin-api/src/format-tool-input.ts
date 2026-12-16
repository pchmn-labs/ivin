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
  task: ["description"],
  subagent: ["description"],
}

// The tool argument a person reads first: the command, the path, the pattern.
export const formatToolInput = (name: string, input: unknown): string => {
  const keys = MAIN_FIELDS[name]
  if (keys !== undefined && typeof input === "object" && input !== null) {
    for (const key of keys) {
      const value = (input as Record<string, unknown>)[key]
      if (typeof value === "string") return value
    }
  }
  return JSON.stringify(input, null, 2) ?? ""
}
