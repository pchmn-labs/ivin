import { ServerRpcs } from "@ivin/contracts/server"
import { doctor } from "../../modules/server/usecases/doctor.ts"
import { getHomeFolder } from "../../modules/server/usecases/get-home-folder.ts"
import { getRunOptions } from "../../modules/server/usecases/get-run-options.ts"
import { getVersion } from "../../modules/server/usecases/get-version.ts"
import { listHarnesses } from "../../modules/server/usecases/list-harnesses.ts"
import { logFailures } from "./log-failures.ts"

export const serverHandlers = ServerRpcs.toLayer(
  logFailures(
    ServerRpcs.of({
      "server.getVersion": () => getVersion,
      "server.listHarnesses": () => listHarnesses,
      "server.getRunOptions": ({ harness }) => getRunOptions(harness),
      "server.getHomeFolder": () => getHomeFolder,
      "server.doctor": () => doctor,
    }),
  ),
)
