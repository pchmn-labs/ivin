import type { ServerInfo } from "../modules/server/usecases/server-info.ts"

export const testServerInfo: ServerInfo["Service"] = { version: "1.2.3", homeFolder: "/Users/me" }
