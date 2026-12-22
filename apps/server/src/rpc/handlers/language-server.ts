import { LanguageServerRpcs } from "@ivin/contracts/language-server"
import { Effect, Layer, Stream } from "effect"
import { layerChildProcessLauncher } from "../../modules/language-server/adapters/child-process-launcher.ts"
import { layerFsTsgoFinder } from "../../modules/language-server/adapters/fs-tsgo-finder.ts"
import {
  LanguageServers,
  layerLanguageServers,
} from "../../modules/language-server/usecases/language-servers.ts"
import { layerLanguageServerFiles } from "../language-server-files.ts"
import { SessionLanguageServers } from "../../modules/session/usecases/session-language-servers.ts"
import { logFailures } from "./log-failures.ts"

export const layerLanguageServerAdapters = Layer.mergeAll(
  layerLanguageServerFiles,
  layerFsTsgoFinder,
  layerChildProcessLauncher,
)

const layerSessionLanguageServers = Layer.effect(SessionLanguageServers)(
  LanguageServers.useSync(({ release }) => ({ release })),
)

export const layerLanguageServerServices = layerSessionLanguageServers.pipe(
  Layer.provideMerge(layerLanguageServers),
  Layer.provideMerge(layerLanguageServerAdapters),
)

export const languageServerHandlers = LanguageServerRpcs.toLayer(
  logFailures(
    LanguageServerRpcs.of({
      "languageServer.resolve": ({ sessionId, path }) =>
        Effect.flatMap(LanguageServers, (servers) => servers.resolve(sessionId, path)),
      "languageServer.messages": ({ serverId }) =>
        Stream.unwrap(Effect.map(LanguageServers, (servers) => servers.messages(serverId))),
      "languageServer.send": ({ serverId, data }) =>
        Effect.flatMap(LanguageServers, (servers) => servers.send(serverId, data)),
      "languageServer.show": ({ serverId, viewId, shown }) =>
        Effect.flatMap(LanguageServers, (servers) => servers.show(serverId, viewId, shown)),
    }),
  ),
)
