import { githubPrUrl, githubPrUrlsIn } from "./github-url.ts"

// Where a command starts, after optional VAR=value assignments.
const CREATE_COMMAND =
  /(?:^|[;&|(`\n]|\$\()[ \t]*(?:[A-Za-z_]\w*=\S*[ \t]+)*gh[ \t]+pr[ \t]+create(?=[ \t\n;&|)`]|$)/
const HEREDOC = /<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g
const SINGLE_QUOTED = /'[^']*'/g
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

// A heredoc's body and single-quoted text are data the command reads, never a command it runs.
const runnableText = (text: string) =>
  text.replace(HEREDOC, "<<$2$3\n").replace(SINGLE_QUOTED, "''")

const isCreateTool = (toolName: string) => toolName.endsWith(CREATE_TOOL_SUFFIX)

// Only the shell command or the MCP tool that opens a PR counts; reading one (gh pr view, get_*) does not.
export const createsPullRequest = (toolName: string, input: unknown): boolean =>
  isCreateTool(toolName) || strings(input).some((text) => CREATE_COMMAND.test(runnableText(text)))

// gh prints the new PR's URL on a line of its own; the MCP tool returns it inside JSON.
export const createdPrUrls = (toolName: string, output: string): string[] => {
  if (isCreateTool(toolName)) return githubPrUrlsIn(output)
  const urls = output.split("\n").map((line) => githubPrUrl(line.trim()))
  return [...new Set(urls.filter((url) => url !== null))]
}

export const pushesBranch = (input: unknown): boolean =>
  strings(input).some((text) => PUSH_COMMAND.test(text))

// False when the tool can neither create a PR nor push, whatever its input.
export const mayCreateOrPush = (toolName: string): boolean =>
  !NO_COMMAND_TOOLS.has(toolName.toLowerCase())
