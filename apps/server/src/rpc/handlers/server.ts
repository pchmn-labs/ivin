import { ServerRpcs } from "@ivin/contracts/server"
import { Effect, Stream } from "effect"
import { doctor } from "../../modules/server/usecases/doctor.ts"
import { getHomeFolder } from "../../modules/server/usecases/get-home-folder.ts"
import { getRunOptions } from "../../modules/server/usecases/get-run-options.ts"
import { getVersion } from "../../modules/server/usecases/get-version.ts"
import {
  HarnessVersions,
  layerHarnessVersions,
} from "../../modules/server/usecases/harness-versions.ts"
import { listHarnesses } from "../../modules/server/usecases/list-harnesses.ts"
import { logFailures } from "./log-failures.ts"

export const layerServerServices = layerHarnessVersions

export const serverHandlers = ServerRpcs.toLayer(
  logFailures(
    ServerRpcs.of({
      "server.getVersion": () => getVersion,
      "server.listHarnesses": () => listHarnesses,
      "server.getRunOptions": ({ harness }) => getRunOptions(harness),
      "server.getHomeFolder": () => getHomeFolder,
      "server.watchHarnessVersions": () =>
        Stream.unwrap(Effect.map(HarnessVersions, ({ changes }) => changes)),
      "server.readHarnessVersions": () =>
        Effect.flatMap(HarnessVersions, ({ readInstalled }) => readInstalled),
      "server.checkHarnessUpdates": () => Effect.flatMap(HarnessVersions, ({ check }) => check),
      "server.updateHarness": ({ harness }) =>
        Effect.flatMap(HarnessVersions, ({ update }) => update(harness)),
      "server.doctor": () => doctor,
    }),
  ),
)
