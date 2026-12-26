export interface WebPageInfo {
  readonly key: string
  readonly url: string
  readonly title: string
  readonly sleeping: boolean
}

export interface WebPageConsoleMessage {
  readonly level: string
  readonly text: string
  readonly source: string
  readonly line: number
}

// The turn of a session in which its agent acts on a page: `turn` is the session's own count.
export interface WebPageAgentTurn {
  readonly sessionId: string
  readonly turn: number
}

export type WebPageDriverRequest =
  | { readonly kind: "list"; readonly prefix: string }
  | {
      readonly kind: "open"
      readonly key: string
      readonly url: string
      readonly project?: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "navigate"
      readonly key: string
      readonly url: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | { readonly kind: "close"; readonly key: string }
  | {
      readonly kind: "snapshot"
      readonly key: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "read_text"
      readonly key: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "screenshot"
      readonly key: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "console"
      readonly key: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "click"
      readonly key: string
      readonly ref: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "type"
      readonly key: string
      readonly ref: string
      readonly text: string
      readonly clear?: boolean
      readonly submit?: boolean
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "press"
      readonly key: string
      readonly ref?: string
      readonly keyName: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }
  | {
      readonly kind: "evaluate"
      readonly key: string
      readonly expression: string
      readonly allowedHosts: ReadonlyArray<string>
      readonly agentTurn?: WebPageAgentTurn
    }

export interface WebPageNavigationResult {
  readonly url: string
  readonly title: string
  readonly redirectedTo?: string
}

export interface WebPageActionResult {
  readonly url: string
  readonly title: string
  readonly navigatedTo?: string
}

export interface WebPageSnapshotResult {
  readonly url: string
  readonly title: string
  readonly snapshot: string
}

export interface WebPageTextResult {
  readonly url: string
  readonly title: string
  readonly text: string
}

export interface WebPageScreenshotResult {
  readonly data: string
  readonly mimeType: "image/png"
}

export interface WebPageConsoleResult {
  readonly url: string
  readonly messages: ReadonlyArray<WebPageConsoleMessage>
}

export interface WebPageEvaluateResult {
  readonly url: string
  readonly result: unknown
  readonly navigatedTo?: string
}

export type WebPageDriverReply =
  | { readonly type: "web-page-reply"; readonly id: number; readonly result: unknown }
  | { readonly type: "web-page-reply"; readonly id: number; readonly error: string }

// The window's tokens the agent's overlay over a web page draws with, sent by the window as it themes.
export const AGENT_OVERLAY_TOKENS = [
  "--iv-accent",
  "--iv-agent-cursor",
  "--iv-bg-raised",
  "--iv-border-strong",
  "--iv-text",
  "--iv-shadow-overlay",
  "--iv-font-sans",
  "--iv-text-xs",
  "--iv-text-xs-lh",
  "--iv-text-sm",
  "--iv-weight-medium",
  "--iv-radius-sm",
  "--iv-radius-md",
  "--iv-duration-slow",
  "--iv-ease-out",
  "--iv-ease-in-out",
] as const
