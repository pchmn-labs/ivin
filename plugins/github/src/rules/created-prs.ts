import { githubPrUrlsIn } from "./github-url.ts"

const CREATE_COMMAND = /(?:^|[\s;&|(`'"])gh\s+pr\s+create(?:\s|$|[;&|)`'"])/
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

// Only the shell command or the MCP tool that opens a PR counts; reading one (gh pr view, get_*) does not.
export const createsPullRequest = (toolName: string, input: unknown): boolean =>
  toolName.endsWith(CREATE_TOOL_SUFFIX) || strings(input).some((text) => CREATE_COMMAND.test(text))

export const createdPrUrls = (output: string): string[] => githubPrUrlsIn(output)

export const pushesBranch = (input: unknown): boolean =>
  strings(input).some((text) => PUSH_COMMAND.test(text))

// False when the tool can neither create a PR nor push, whatever its input.
export const mayCreateOrPush = (toolName: string): boolean =>
  !NO_COMMAND_TOOLS.has(toolName.toLowerCase())
