import { LanguageServerRpcs } from "@ivin/contracts/language-server"
import { Effect, Stream } from "effect"
import { LanguageServers } from "../../modules/language-server/usecases/language-servers.ts"

export const languageServerHandlers = LanguageServerRpcs.of({
  "languageServer.resolve": ({ sessionId, path }) =>
    Effect.flatMap(LanguageServers, (servers) => servers.resolve(sessionId, path)),
  "languageServer.messages": ({ serverId }) =>
    Stream.unwrap(Effect.map(LanguageServers, (servers) => servers.messages(serverId))),
  "languageServer.send": ({ serverId, data }) =>
    Effect.flatMap(LanguageServers, (servers) => servers.send(serverId, data)),
  "languageServer.show": ({ serverId, viewId, shown }) =>
    Effect.flatMap(LanguageServers, (servers) => servers.show(serverId, viewId, shown)),
})
