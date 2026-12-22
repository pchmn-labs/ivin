import type { Harness } from "@ivin/contracts/session"
import type { MarkName } from "../../../core/components/harness-mark/harness-mark.tsx"

export interface HarnessDisplay {
  readonly name: string
  // Names the harness's own id for the session, in "Copy … session ID".
  readonly providerName: string
  readonly mark: MarkName
  readonly maxImageBytes: number
}

const FIVE_MB = 5 * 1024 * 1024

// Every harness takes images up to this size.
export const DEFAULT_MAX_IMAGE_BYTES = FIVE_MB

export const HARNESSES: Record<Harness, HarnessDisplay> = {
  claude: { name: "Claude", providerName: "Claude", mark: "claude", maxImageBytes: FIVE_MB },
  codex: { name: "Codex", providerName: "Codex", mark: "agent", maxImageBytes: FIVE_MB },
  acp: { name: "the agent", providerName: "agent", mark: "agent", maxImageBytes: FIVE_MB },
  opencode: {
    name: "OpenCode",
    providerName: "OpenCode",
    mark: "opencode",
    maxImageBytes: FIVE_MB,
  },
  agy: {
    name: "Antigravity",
    providerName: "Antigravity",
    mark: "agy",
    maxImageBytes: FIVE_MB,
  },
  scripted: {
    name: "the scripted agent",
    providerName: "scripted agent",
    mark: "agent",
    maxImageBytes: FIVE_MB,
  },
}
