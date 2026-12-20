import { Effect, Layer } from "effect"
import type { RpcMessage } from "effect/rpc"
import { RpcClient, RpcSerialization } from "effect/rpc"

export interface RpcPort {
  readonly onMessage: (handler: (data: unknown) => void) => void
  readonly postMessage: (data: string) => void
  // Called when the server behind the port is gone: requests still waiting for an answer end with an error.
  readonly onLost?: (handler: () => void) => () => void
}

export const layerClientProtocolMessagePort = (port: RpcPort): Layer.Layer<RpcClient.Protocol> => {
  const serialization = RpcSerialization.json
  return Layer.effect(RpcClient.Protocol)(
    RpcClient.Protocol.make(
      Effect.fnUntraced(function* (writeResponse, clientIds) {
        const parser = serialization.makeUnsafe()
        const context = yield* Effect.context<never>()
        const run = Effect.runForkWith(context)
        // Routes per-request replies to the owning client instead of fanning out to every domain client.
        const owners = new Map<string, number>()

        port.onMessage((data) => {
          if (typeof data !== "string") return
          for (const message of parser.decode(
            data,
          ) as ReadonlyArray<RpcMessage.FromServerEncoded>) {
            if ("requestId" in message && message.requestId !== undefined) {
              const id = String(message.requestId)
              const owner = owners.get(id)
              if (message._tag === "Exit") owners.delete(id)
              if (owner !== undefined) {
                run(writeResponse(owner, message))
                continue
              }
            }
            if (message._tag === "Defect") owners.clear()
            for (const clientId of clientIds) run(writeResponse(clientId, message))
          }
        })

        const stopListening = port.onLost?.(() => {
          owners.clear()
          const defect: RpcMessage.FromServerEncoded = {
            _tag: "Defect",
            defect: "ivin's server stopped",
          }
          for (const clientId of clientIds) run(writeResponse(clientId, defect))
        })

        if (stopListening) yield* Effect.addFinalizer(() => Effect.sync(stopListening))

        return {
          send: (clientId, request) =>
            Effect.sync(() => {
              if (request._tag === "Request") owners.set(String(request.id), clientId)
              else if (request._tag === "Interrupt") owners.delete(String(request.requestId))
              const encoded = parser.encode(request)
              if (encoded !== undefined) port.postMessage(encoded as string)
            }),
          supportsAck: true,
          supportsTransferables: false,
          codecFor: serialization.codecFor,
        }
      }),
    ),
  )
}
