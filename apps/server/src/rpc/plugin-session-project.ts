import { Effect, Layer } from "effect"
import { SessionStore } from "../modules/session/usecases/session-store.ts"
import { PluginSessionProject } from "./plugin-session-scope.ts"

export const layerPluginSessionProject = Layer.effect(PluginSessionProject)(
  Effect.map(
    SessionStore,
    (sessions) => (sessionId: string) =>
      Effect.map(sessions.findById(sessionId), (session) => session?.projectPath ?? null),
  ),
)
