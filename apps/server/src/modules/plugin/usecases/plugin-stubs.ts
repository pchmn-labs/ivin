import { Effect, Layer, Stream } from "effect"
import { layerPluginBridge } from "./plugin-bridge.ts"
import { PluginServices } from "./plugin-services.ts"
import { PluginStorage } from "./plugin-storage.ts"

// For a test of the host's run that reaches no module above `plugin`.
export const layerPluginStubs = Layer.mergeAll(
  layerPluginBridge,
  Layer.succeed(PluginStorage)({
    get: () => Effect.succeed(undefined),
    set: () => Effect.void,
  }),
  Layer.succeed(PluginServices)({
    addAnnotation: () => Effect.succeed(null),
    removeAnnotation: () => Effect.void,
    listAnnotations: () => Effect.succeed([]),
    listAllAnnotations: () => Effect.succeed([]),
    listSessions: Effect.succeed([]),
    getSession: () => Effect.succeed(null),
    getTranscriptEvent: () => Effect.succeed(null),
    listTranscriptEvents: () => Effect.succeed({ events: [], next: null }),
    askApproval: () => Effect.succeed(null),
    sendMessage: () => Effect.succeed(null),
    createSession: () => Effect.succeed(null),
    pluginSettings: Effect.succeed([]),
    pluginSettingChanges: Stream.empty,
    setPluginSetting: () => Effect.void,
    openSubView: () => Effect.void,
    driveWebPage: () => Effect.succeed(null),
  }),
)
