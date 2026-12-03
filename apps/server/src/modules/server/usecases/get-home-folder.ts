import { Effect } from "effect"
import { ServerInfo } from "./server-info.ts"

export const getHomeFolder = Effect.gen(function* () {
  const { homeFolder } = yield* ServerInfo
  return { path: homeFolder }
})
