import type { Harness } from "@ivin/contracts/harness"
import { type HarnessVersion, ServerRpcs } from "@ivin/contracts/server"
import { Effect, Stream } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

const watchedVersionsAtom = serverRuntime
  .atom(
    Stream.unwrap(
      Effect.map(rpcClient(ServerRpcs), (client) => client["server.watchHarnessVersions"]()),
    ),
  )
  .pipe(Atom.keepAlive)

const noVersions: ReadonlyArray<HarnessVersion> = []

export const harnessVersionsAtom = Atom.readable((get) =>
  AsyncResult.getOrElse(get(watchedVersionsAtom), () => noVersions),
)

export const harnessVersionOf = Atom.family((harness: Harness) =>
  Atom.readable(
    (get) => get(harnessVersionsAtom).find((version) => version.harness === harness) ?? null,
  ),
)

// Mounted while the versions are on screen, so one changed outside ivin shows right.
export const readHarnessVersionsAtom = serverRuntime.atom(
  Effect.flatMap(rpcClient(ServerRpcs), (client) => client["server.readHarnessVersions"]()),
)

export const checkHarnessUpdatesAtom = serverRuntime.fn<void>()(() =>
  Effect.flatMap(rpcClient(ServerRpcs), (client) => client["server.checkHarnessUpdates"]()),
)

export const updateHarnessOf = Atom.family((harness: Harness) =>
  serverRuntime.fn<void>()(() =>
    Effect.flatMap(rpcClient(ServerRpcs), (client) => client["server.updateHarness"]({ harness })),
  ),
)
