import type { AnnotationTarget } from "@ivin/contracts/annotation"
import type { WorkingFolderChoice } from "@ivin/contracts/session"
import type { PluginSetting } from "@ivin/contracts/setting"
import type { SubView } from "@ivin/contracts/tab"
import type { MessageSender, PluginApproval } from "@ivin/contracts/transcript"
import type { WebPageDriverRequest } from "@ivin/contracts/web-page"
import type { EventPageArgs } from "../rules/event-page.ts"
import { Context, Data, type Effect, type Schema, type Stream } from "effect"

export class PluginCallFailed extends Data.TaggedError("PluginCallFailed")<{
  readonly reason: string
}> {}

// What a server half's `ctx` reaches in modules above `plugin`; `rpc/` builds the Layer.
export class PluginServices extends Context.Service<
  PluginServices,
  {
    readonly addAnnotation: (
      ns: string,
      target: AnnotationTarget,
      kind: string,
      data: Schema.Json,
    ) => Effect.Effect<unknown, PluginCallFailed>
    // Refuses an annotation of another namespace, or whose target `allowed` refuses.
    readonly removeAnnotation: (
      ns: string,
      id: string,
      allowed?: (target: AnnotationTarget) => Effect.Effect<boolean>,
    ) => Effect.Effect<void, PluginCallFailed>
    readonly listAnnotations: (
      ns: string,
      target: AnnotationTarget,
      kind: string | null,
    ) => Effect.Effect<ReadonlyArray<unknown>, PluginCallFailed>
    // Every namespace's annotations, for reading.
    readonly listAllAnnotations: (
      target: AnnotationTarget,
      kind: string | null,
    ) => Effect.Effect<ReadonlyArray<unknown>, PluginCallFailed>
    // The sessions of every project, archived ones left out.
    readonly listSessions: Effect.Effect<ReadonlyArray<unknown>>
    readonly getSession: (sessionId: string) => Effect.Effect<unknown>
    readonly getTranscriptEvent: (eventId: string) => Effect.Effect<unknown>
    // Archived sessions included; fails for a session that does not exist.
    readonly listTranscriptEvents: (
      sessionId: string,
      page: EventPageArgs,
    ) => Effect.Effect<unknown, PluginCallFailed>
    // The id of the choice the user picked; null with no turn running in the session or when it ends first.
    readonly askApproval: (
      sessionId: string,
      request: PluginApproval,
    ) => Effect.Effect<string | null>
    // A message sent while the agent's turn runs waits, as one sent from the composer.
    readonly sendMessage: (
      sessionId: string,
      text: string,
      sender: MessageSender,
    ) => Effect.Effect<unknown, PluginCallFailed>
    // Resolves once the session exists and its tab is open; `text`, its first message, is sent after.
    readonly createSession: (request: {
      readonly projectPath: string
      readonly text: string | null
      readonly workingFolder: WorkingFolderChoice | undefined
      readonly sender: MessageSender
    }) => Effect.Effect<unknown, PluginCallFailed>
    readonly pluginSettings: Effect.Effect<ReadonlyArray<PluginSetting>>
    // The current settings first, then each change.
    readonly pluginSettingChanges: Stream.Stream<ReadonlyArray<PluginSetting>>
    readonly setPluginSetting: (
      pluginId: string,
      key: string,
      value: Schema.Json,
    ) => Effect.Effect<void, PluginCallFailed>
    readonly openSubView: (
      sessionId: string,
      subView: SubView,
    ) => Effect.Effect<void, PluginCallFailed>
    readonly driveWebPage: (
      request: WebPageDriverRequest,
    ) => Effect.Effect<unknown, PluginCallFailed>
  }
>()("ivin/server/PluginServices") {}
