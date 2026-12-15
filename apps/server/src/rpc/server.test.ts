import { scriptedRunOptions } from "@ivin/harness"
import { Effect } from "effect"
import { RpcTest } from "effect/rpc"
import { expect, test } from "vitest"
import { ServerRpcs } from "@ivin/contracts/server"
import { serverLayer } from "./test-server.ts"

const makeClient = () => RpcTest.makeClient(ServerRpcs)
type Client = Effect.Success<ReturnType<typeof makeClient>>

const withServer = <A, E>(use: (client: Client) => Effect.Effect<A, E>) =>
  makeClient().pipe(
    Effect.flatMap(use),
    Effect.provide(serverLayer()),
    Effect.scoped,
    Effect.runPromise,
  )

test("server.getVersion answers with the version the server was built with", async () => {
  expect(await withServer((client) => client["server.getVersion"]())).toEqual({ version: "1.2.3" })
})

test("server.getHomeFolder answers with the home folder the server was started with", async () => {
  expect(await withServer((client) => client["server.getHomeFolder"]())).toEqual({
    path: "/Users/me",
  })
})

test("server.listHarnesses answers with each harness the server runs and the default", async () => {
  expect(await withServer((client) => client["server.listHarnesses"]())).toEqual({
    harnesses: [{ id: "scripted", program: null }],
    default: "scripted",
  })
})

test("server.getRunOptions answers with a harness's run options, and null for one it does not run", async () => {
  expect(
    await withServer((client) => client["server.getRunOptions"]({ harness: "scripted" })),
  ).toEqual(scriptedRunOptions)
  expect(
    await withServer((client) => client["server.getRunOptions"]({ harness: "opencode" })),
  ).toBeNull()
})
