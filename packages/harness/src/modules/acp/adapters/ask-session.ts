import { setTimeout as sleep } from "node:timers/promises"
import type { AgentCommand } from "@ivin/contracts/session"
import { Duration, Effect } from "effect"
import { HarnessError } from "../../../shared/harness-provider.ts"
import { commandsOfUpdate } from "../rules/agent-commands.ts"
import { INITIALIZE_PARAMS, capabilitiesOf, sessionParams } from "../rules/capabilities.ts"
import { type ConfigOption, configOptionsOf } from "../rules/config-options.ts"
import type { Variables } from "../../../shared/harness-variables.ts"
import { type AgentCommandLine, spawnAgent, stopAgent } from "./agent-process.ts"
import { rpcConnection } from "./json-rpc.ts"

// The agent lists its commands right after it answers session/new.
const COMMANDS_WAIT_MS = 1_500

export interface SessionFacts {
  readonly configOptions: readonly ConfigOption[]
  readonly commands: readonly AgentCommand[] | null
}

const ask = async (
  process: ReturnType<typeof spawnAgent>,
  cwd: string,
  extraDirectories: readonly string[],
  waitForCommands: boolean,
): Promise<SessionFacts> => {
  let commands: AgentCommand[] | null = null
  let listed = () => {}
  const commandsListed = new Promise<void>((resolve) => (listed = resolve))
  const rpc = rpcConnection(process.child.stdin, process.child.stdout, {
    onNotification: (method, params) => {
      if (method !== "session/update") return
      commands = commandsOfUpdate(params) ?? commands
      if (commands !== null) listed()
    },
  })
  const capabilities = capabilitiesOf(await rpc.request("initialize", INITIALIZE_PARAMS))
  const session = await rpc.request(
    "session/new",
    sessionParams(cwd, extraDirectories, capabilities),
  )
  if (waitForCommands) await Promise.race([commandsListed, sleep(COMMANDS_WAIT_MS)])
  const sessionId = (session as { sessionId?: unknown } | null)?.sessionId
  // Asking leaves no conversation in the agent's history.
  if (capabilities.deleteSession && typeof sessionId === "string")
    await rpc.request("session/delete", { sessionId }).catch(() => undefined)
  return { configOptions: configOptionsOf(session) ?? [], commands }
}

// Opens a session to read what the agent offers in `cwd`, then deletes it.
export const askSession = (
  agent: AgentCommandLine & { readonly name: string },
  cwd: string,
  extraDirectories: readonly string[],
  timeout: Duration.Input,
  killGrace: Duration.Input,
  variables: Variables,
  waitForCommands = true,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => spawnAgent(agent, cwd, variables)),
    (process) =>
      Effect.tryPromise({
        try: () => ask(process, cwd, extraDirectories, waitForCommands),
        catch: (cause) =>
          new HarnessError({
            message: `${agent.name} did not open a session: ${cause instanceof Error ? cause.message : String(cause)}`,
            cause,
          }),
      }).pipe(
        Effect.timeoutOrElse({
          duration: timeout,
          orElse: () =>
            Effect.fail(
              new HarnessError({
                message: `${agent.name} did not answer within ${Duration.format(Duration.fromInputUnsafe(timeout))}`,
              }),
            ),
        }),
      ),
    (process) => stopAgent(process, killGrace),
  )
