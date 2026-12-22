import { scheduleTask } from "@effect/atom-react"
import type { Layer } from "effect"
import { AtomRegistry } from "effect/reactivity"
import type { RpcClient } from "effect/rpc"
import { serverClientLayerAtom } from "./server-client.ts"

// As `RegistryProvider` does: with the default, production React never shows the server's answers.
export const makeRegistry = (
  initialValues?: NonNullable<Parameters<typeof AtomRegistry.make>[0]>["initialValues"],
) => AtomRegistry.make({ scheduleTask, ...(initialValues !== undefined && { initialValues }) })

export const makeTestRegistry = <S extends { readonly layer: Layer.Layer<RpcClient.Protocol> }>(
  server: S,
) => ({
  server,
  registry: makeRegistry([[serverClientLayerAtom, server.layer]]),
})
