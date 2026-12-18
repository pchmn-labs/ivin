import type { McpServer } from "@ivin/harness"

// `ivin` is on the PATH the desktop app gives the server; an agent may not pass its own environment on to the servers it starts.
export const ivinMcpServers = (
  sessionId: string,
  tools: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): McpServer[] => {
  const socket = env["IVIN_SOCKET"]
  // An empty socket means this ivin serves none, so the tools could not reach it.
  if (socket === "") return []
  return [
    {
      name: "ivin",
      command: "ivin",
      args: ["mcp"],
      env: {
        IVIN_SESSION_ID: sessionId,
        ...(socket === undefined ? {} : { IVIN_SOCKET: socket }),
        ...(env["IVIN_HOME"] === undefined ? {} : { IVIN_HOME: env["IVIN_HOME"] }),
      },
      tools,
    },
  ]
}
