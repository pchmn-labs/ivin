// PROTOTYPE for #943, throwaway. The variables of each agent, in memory.
import { useSyncExternalStore } from "react"
import type { Case } from "./variants.ts"

export const AGENTS = ["claude", "opencode", "agy"] as const
export type Agent = (typeof AGENTS)[number]
export const NAMES: Record<Agent, string> = { claude: "Claude Code", opencode: "OpenCode", agy: "Antigravity" }
export interface Variable {
  readonly name: string
  readonly value: string
}
export type Variables = ReadonlyArray<Variable>

export const shownCase = (new URLSearchParams(location.search).get("case") ?? "some") as Case
const todo = { name: "CLAUDE_CODE_ENABLE_TODO_TOOLS", value: "1" }
const configFolder = { name: "CLAUDE_CONFIG_DIR", value: "/Users/lea/.claude-work" }
const many: Variables = [
  todo,
  configFolder,
  { name: "ANTHROPIC_BASE_URL", value: "https://llm-gateway.internal.example.com/anthropic/v1/teams/platform-tooling/environments/production" },
  { name: "BASH_DEFAULT_TIMEOUT_MS", value: "300000" },
  { name: "BASH_MAX_TIMEOUT_MS", value: "1200000" },
  { name: "BASH_MAX_OUTPUT_LENGTH", value: "60000" },
  { name: "MAX_MCP_OUTPUT_TOKENS", value: "50000" },
  { name: "MCP_TIMEOUT", value: "30000" },
  { name: "MCP_TOOL_TIMEOUT", value: "120000" },
  { name: "HTTPS_PROXY", value: "http://proxy.example.com:8080" },
  { name: "NO_PROXY", value: "localhost,127.0.0.1,.example.com,.internal.example.com,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16" },
  { name: "NODE_EXTRA_CA_CERTS", value: "/Users/lea/certs/example-root-ca.pem" },
  { name: "DISABLE_TELEMETRY", value: "1" },
  { name: "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", value: "" },
]
const none: Record<Agent, Variables> = { claude: [], opencode: [], agy: [] }
let current: Record<Agent, Variables> =
  shownCase === "empty"
    ? none
    : {
        claude: shownCase === "many" ? many : [todo, configFolder],
        opencode: [{ name: "OPENCODE_FLAGS", value: "todo" }],
        agy: [],
      }
let failed: Agent | null = shownCase === "failed" ? "claude" : null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useVariables = (agent: Agent) => useSyncExternalStore(subscribe, () => current[agent])
export const useFailed = (agent: Agent) => useSyncExternalStore(subscribe, () => failed === agent)
export const save = (agent: Agent, next: Variables) => {
  current = { ...current, [agent]: next }
  // In the failed case every save on Claude Code fails until Retry.
  if (shownCase === "failed" && agent === "claude") failed = agent
  tell()
}
export const retry = () => {
  failed = null
  tell()
}

export const nameProblem = (name: string, others: ReadonlyArray<string>): string | null =>
  name === ""
    ? "Enter a name."
    : name === "PATH"
      ? "ivin sets PATH itself, so agents find the ivin command."
      : name.startsWith("IVIN_")
        ? "ivin sets the names that start with IVIN_ itself."
        : /[=\s]/.test(name)
          ? "A name has no spaces and no equals sign."
          : others.includes(name)
            ? `${name} is already in the list.`
            : null

export const REFUSED: Variable = { name: "PATH", value: "/opt/homebrew/bin" }
export const SECRETS = "Values are saved as plain text that agents can read. Do not put secrets here."
