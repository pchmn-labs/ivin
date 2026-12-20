import { Layer } from "effect"
import { type Rpc, type RpcGroup, RpcServer } from "effect/rpc"
import { layerProtocolMessagePort, type RpcServerPort } from "@ivin/state/rpc-server-protocol"
import { listenOnUnixSocket } from "../shared/adapters/unix-socket.ts"
import { ServerInfo } from "../modules/server/usecases/server-info.ts"

export const serveGroupOverPort = <R extends Rpc.Any, E, Services>(
  group: RpcGroup.RpcGroup<R>,
  handlerLayer: Layer.Layer<Rpc.ToHandler<R>, E, Services>,
  port: RpcServerPort,
  info: ServerInfo["Service"],
) =>
  RpcServer.layer(group, { disableFatalDefects: true }).pipe(
    Layer.provide(handlerLayer),
    Layer.provide(Layer.succeed(ServerInfo)(info)),
    Layer.provide(layerProtocolMessagePort(port)),
  )

export const serveGroupOverSocket = <R extends Rpc.Any, E, Services>(
  group: RpcGroup.RpcGroup<R>,
  handlerLayer: Layer.Layer<Rpc.ToHandler<R>, E, Services>,
  path: string,
  info: ServerInfo["Service"],
) =>
  listenOnUnixSocket(path, (port) =>
    Layer.launch(serveGroupOverPort(group, handlerLayer, port, info)),
  )
