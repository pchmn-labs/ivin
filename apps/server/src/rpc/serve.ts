import { CliSocketRpcs, Rpcs } from "@ivin/contracts/rpcs"
import { Effect, Layer } from "effect"
import type { RpcServerPort } from "@ivin/state/rpc-server-protocol"
import type { ServerInfo } from "../modules/server/usecases/server-info.ts"
import { handlers } from "./handlers.ts"
import { serveGroupOverPort, serveGroupOverSocket } from "./serve-group.ts"

export const serveOverPort = (port: RpcServerPort, info: ServerInfo["Service"]) =>
  serveGroupOverPort(Rpcs, handlers, port, info)

// Each connection is one more client of the same handlers, limited to the CLI's RPCs.
export const serveOverSocket = (path: string, info: ServerInfo["Service"]) =>
  serveGroupOverSocket(CliSocketRpcs, handlers, path, info)

export interface ClosablePort extends RpcServerPort {
  readonly onClose: (handler: () => void) => void
}

export const serveOverClosingPort = (port: ClosablePort, info: ServerInfo["Service"]) =>
  Effect.raceFirst(
    Layer.launch(serveOverPort(port, info)),
    Effect.callback<void>((resume) => port.onClose(() => resume(Effect.void))),
  )
