import { CliRpcs } from "@ivin/contracts/cli"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

export const getShellInstallAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* rpcClient(CliRpcs)
    return yield* client["cli.getShellInstall"]()
  }),
)
