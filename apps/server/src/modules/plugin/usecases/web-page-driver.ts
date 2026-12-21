import type { WebPageDriverRequest } from "@ivin/contracts/web-page"
import { Context, Effect, Layer } from "effect"
import { PluginCallFailed } from "./plugin-services.ts"

// Drives the desktop app's web pages from the server; unavailable outside Electron.
export class WebPageDriver extends Context.Service<
  WebPageDriver,
  {
    readonly drive: (request: WebPageDriverRequest) => Effect.Effect<unknown, PluginCallFailed>
  }
>()("ivin/server/WebPageDriver") {}

export const layerNoWebPageDriver = Layer.succeed(WebPageDriver)({
  drive: () =>
    Effect.fail(
      new PluginCallFailed({
        reason: "Web page automation is only available in the desktop app.",
      }),
    ),
})
