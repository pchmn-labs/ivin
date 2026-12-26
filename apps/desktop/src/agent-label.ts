import type { WebPageDriverRequest } from "@ivin/contracts/web-page"

export type AgentRequest = Exclude<WebPageDriverRequest, { kind: "list" } | { kind: "close" }>

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname : url)

const quoted = (name: string | undefined) => (name ? ` “${name}”` : "")

// What the page's address bar says while the agent's call runs.
export const agentLabel = (request: AgentRequest, elementName?: string): string => {
  switch (request.kind) {
    case "open":
    case "navigate":
      return `Going to ${hostOf(request.url)}`
    case "snapshot":
    case "read_text":
      return "Reading the page"
    case "console":
      return "Reading the console"
    case "screenshot":
      return "Taking a screenshot"
    case "evaluate":
      return "Running a script on the page"
    case "click":
      return `Clicking${quoted(elementName)}`
    case "type":
      return elementName ? `Typing in “${elementName}”` : "Typing"
    case "press":
      return elementName
        ? `Pressing ${request.keyName} in “${elementName}”`
        : `Pressing ${request.keyName}`
  }
}

// The word beside the agent's cursor.
export const cursorLabel = (
  request: Extract<AgentRequest, { kind: "click" | "type" | "press" }>,
): string => {
  if (request.kind === "click") return "Clicking"
  if (request.kind === "type") return "Typing"
  return `Pressing ${request.keyName}`
}
