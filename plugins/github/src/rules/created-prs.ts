import { githubPrUrl, githubPrUrlsIn } from "./github-url.ts"

// Where a command starts, after shell keywords, command prefixes and VAR=value assignments.
const CREATE_COMMAND =
  /(?:^|[;&|(`{\n]|\$\()[ \t]*(?:(?:then|do|else|!|env|time|command|exec|nohup|timeout[ \t]+\S+|[A-Za-z_]\w*=\S*)[ \t]+)*gh[ \t]+pr[ \t]+create(?=[ \t\n;&|)`]|$)/
// The delimiter starts with a letter, so `1<<3` is a shift, not a heredoc.
const HEREDOC = /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g
// `bash -c '…'` runs its quoted text.
const SHELL_SCRIPT_FLAG = /(?:^|\s)-l?c[ \t]*$/
const PUSH_COMMAND = /(?:^|[\s;&|(`'"])git\s+(?:-C\s+\S+\s+)?push(?:\s|$|[;&|)`'"])/
const CREATE_TOOL_SUFFIX = "create_pull_request"
// The file, search and subagent tools of the harnesses: their input is text, never a command that runs.
const NO_COMMAND_TOOLS = new Set([
  "read",
  "edit",
  "multiedit",
  "write",
  "notebookedit",
  "patch",
  "apply_patch",
  "grep",
  "glob",
  "list",
  "skill",
  "task",
  "agent",
  "subagent",
])

const strings = (value: unknown, found: string[] = []): string[] => {
  if (typeof value === "string") found.push(value)
  else if (Array.isArray(value)) for (const item of value) strings(item, found)
  else if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) strings(item, found)
  }
  return found
}

// Blanks single-quoted text outside double quotes, unless a shell runs it.
const withoutSingleQuoted = (text: string) => {
  let kept = ""
  let inDouble = false
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!
    if (char === "\\") {
      kept += text.slice(at, at + 2)
      at++
    } else if (char === '"') {
      inDouble = !inDouble
      kept += char
    } else if (char === "'" && !inDouble) {
      const end = text.indexOf("'", at + 1)
      const quoted = end === -1 ? text.slice(at + 1) : text.slice(at + 1, end)
      kept += SHELL_SCRIPT_FLAG.test(kept) ? `'${quoted}'` : "''"
      if (end === -1) break
      at = end
    } else kept += char
  }
  return kept
}

// A heredoc's body and single-quoted text are data the command reads, never a command it runs.
const runnableText = (text: string) => withoutSingleQuoted(text.replace(HEREDOC, "<<$2$3\n"))

const isCreateTool = (toolName: string) => toolName.endsWith(CREATE_TOOL_SUFFIX)

// Only the shell command or the MCP tool that opens a PR counts; reading one (gh pr view, get_*) does not.
export const createsPullRequest = (toolName: string, input: unknown): boolean =>
  isCreateTool(toolName) || strings(input).some((text) => CREATE_COMMAND.test(runnableText(text)))

// gh prints the new PR's URL at the end of a line; the MCP tool returns it inside JSON.
export const createdPrUrls = (toolName: string, output: string): string[] => {
  if (isCreateTool(toolName)) return githubPrUrlsIn(output)
  const urls = output.split("\n").map((line) => githubPrUrl(line.trim().split(/\s+/).at(-1)!))
  return [...new Set(urls.filter((url) => url !== null))]
}

export const pushesBranch = (input: unknown): boolean =>
  strings(input).some((text) => PUSH_COMMAND.test(text))

// False when the tool can neither create a PR nor push, whatever its input.
export const mayCreateOrPush = (toolName: string): boolean =>
  !NO_COMMAND_TOOLS.has(toolName.toLowerCase())
