import type { McpServer } from "../../../shared/harness-provider.ts"
import { acpMcpServers } from "./trusted-tool.ts"
import * as Schema from "effect/Schema"

const present = Schema.optional(Schema.NullOr(Schema.Unknown))

const InitializeResult = Schema.Struct({
  agentCapabilities: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        loadSession: Schema.optional(Schema.NullOr(Schema.Boolean)),
        promptCapabilities: Schema.optional(
          Schema.NullOr(Schema.Struct({ image: Schema.optional(Schema.NullOr(Schema.Boolean)) })),
        ),
        sessionCapabilities: Schema.optional(
          Schema.NullOr(
            Schema.Struct({
              resume: present,
              additionalDirectories: present,
              delete: present,
              list: present,
              close: present,
            }),
          ),
        ),
      }),
    ),
  ),
})
const decode = Schema.decodeUnknownOption(InitializeResult)

export interface AgentCapabilities {
  readonly loadSession: boolean
  readonly resume: boolean
  readonly additionalDirectories: boolean
  readonly deleteSession: boolean
  readonly listSessions: boolean
  readonly closeSession: boolean
  readonly images: boolean
}

// What an initialize answer says the agent can do; an answer that does not decode offers nothing optional.
export const capabilitiesOf = (result: unknown): AgentCapabilities => {
  const decoded = decode(result)
  const agent = decoded._tag === "Some" ? decoded.value.agentCapabilities : null
  const session = agent?.sessionCapabilities
  return {
    loadSession: agent?.loadSession === true,
    resume: session?.resume != null,
    additionalDirectories: session?.additionalDirectories != null,
    deleteSession: session?.delete != null,
    listSessions: session?.list != null,
    closeSession: session?.close != null,
    images: agent?.promptCapabilities?.image === true,
  }
}

export const initializeParams = (meta: Readonly<Record<string, unknown>> = {}) => ({
  protocolVersion: 1,
  // ivin reads and writes no file and runs no terminal for the agent: it does that itself.
  clientCapabilities: {
    fs: { readTextFile: false, writeTextFile: false },
    terminal: false,
    elicitation: { form: {} },
    ...(Object.keys(meta).length > 0 ? { _meta: meta } : {}),
  },
})

export const INITIALIZE_PARAMS = initializeParams()

export const sessionParams = (
  cwd: string,
  extraDirectories: readonly string[],
  capabilities: AgentCapabilities,
  mcpServers: readonly McpServer[] = [],
) => ({
  cwd,
  mcpServers: acpMcpServers(mcpServers),
  ...(capabilities.additionalDirectories && extraDirectories.length > 0
    ? { additionalDirectories: [...extraDirectories] }
    : {}),
})
