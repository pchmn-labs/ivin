import type { MessageSender } from "@ivin/contracts/transcript"
import { Effect, Layer, Stream } from "effect"
import { ProjectStore } from "../modules/project/usecases/project-store.ts"
import { createSession } from "../modules/session/usecases/create-session.ts"
import { SessionFeed } from "../modules/session/usecases/session-feed.ts"
import { forkFirstMessage, sendMessage } from "../modules/session/usecases/send-message.ts"
import { addTab } from "../modules/tab/usecases/add-tab.ts"
import { openSubView } from "../modules/tab/usecases/open-sub-view.ts"
import { TabPushes } from "../modules/tab/usecases/tab-pushes.ts"
import { addAnnotation } from "../modules/annotation/usecases/add-annotation.ts"
import { AnnotationStore } from "../modules/annotation/usecases/annotation-store.ts"
import { listAnnotations } from "../modules/annotation/usecases/list-annotations.ts"
import { removeAnnotation } from "../modules/annotation/usecases/remove-annotation.ts"
import { apiValues } from "../modules/plugin/rules/api-values.ts"
import type { PluginBridge } from "../modules/plugin/usecases/plugin-bridge.ts"
import { PluginCallFailed, PluginServices } from "../modules/plugin/usecases/plugin-services.ts"
import { WebPageDriver } from "../modules/plugin/usecases/web-page-driver.ts"
import { SessionRuns } from "../modules/session/usecases/session-runs.ts"
import { SessionStore } from "../modules/session/usecases/session-store.ts"
import { CurrentSettings } from "../modules/setting/usecases/current-settings.ts"
import { setSetting } from "../modules/setting/usecases/set-setting.ts"
import { AnnotationFeed } from "../modules/annotation/usecases/annotation-feed.ts"
import { getEvent } from "../modules/transcript/usecases/get-event.ts"
import { listEvents } from "../modules/transcript/usecases/list-events.ts"

const reason = (error: { readonly _tag: string }) => `${error._tag}`

export const layerPluginServices = Layer.effect(PluginServices)(
  Effect.gen(function* () {
    const store = yield* AnnotationStore
    yield* AnnotationFeed
    const sessions = yield* SessionStore
    const settings = yield* CurrentSettings
    const transcriptContext =
      yield* Effect.context<Effect.Services<ReturnType<typeof listEvents>>>()
    const runs = yield* SessionRuns
    const tabPushes = yield* TabPushes
    const webPages = yield* WebPageDriver
    const context = yield* Effect.context<AnnotationStore | AnnotationFeed | PluginBridge>()
    const settingContext = yield* Effect.context<Effect.Services<ReturnType<typeof setSetting>>>()
    const subViewContext = yield* Effect.context<Effect.Services<ReturnType<typeof openSubView>>>()
    const sessionContext = yield* Effect.context<
      | Effect.Services<ReturnType<typeof sendMessage>>
      | Effect.Services<ReturnType<typeof createSession>>
      | Effect.Services<ReturnType<typeof addTab>>
      | ProjectStore
      | SessionFeed
    >()
    const send = (sessionId: string, text: string, sender: MessageSender) =>
      // Accepted, a message is sent even when the caller stops waiting.
      Effect.uninterruptible(
        sendMessage(sessionId, crypto.randomUUID(), text, [], undefined, { sender }),
      )
    const failing = <A, E extends { readonly _tag: string }>(
      effect: Effect.Effect<A, E, AnnotationStore | AnnotationFeed | PluginBridge>,
    ) =>
      effect.pipe(
        Effect.provideContext(context),
        Effect.mapError((error) => new PluginCallFailed({ reason: reason(error) })),
      )
    return {
      addAnnotation: (ns, target, kind, data) =>
        failing(addAnnotation(target, ns, kind, data)).pipe(Effect.map(apiValues)),
      removeAnnotation: (ns, id, allowed) =>
        Effect.gen(function* () {
          const annotation = yield* store.find(id)
          if (annotation !== null && annotation.ns !== ns) {
            return yield* new PluginCallFailed({
              reason: "The annotation belongs to another plugin.",
            })
          }
          if (
            annotation !== null &&
            allowed !== undefined &&
            !(yield* allowed(annotation.target))
          ) {
            return yield* new PluginCallFailed({
              reason: "The annotation is on another project.",
            })
          }
          yield* failing(removeAnnotation(id))
        }),
      listAnnotations: (ns, target, kind) =>
        failing(listAnnotations(target, kind)).pipe(
          Effect.map((all) => all.filter((annotation) => annotation.ns === ns).map(apiValues)),
        ),
      listAllAnnotations: (target, kind) =>
        failing(listAnnotations(target, kind)).pipe(Effect.map((all) => all.map(apiValues))),
      listSessions: sessions.listAll.pipe(
        Effect.map((all) => all.filter((session) => session.archivedAt === null).map(apiValues)),
      ),
      getSession: (sessionId) =>
        sessions
          .findById(sessionId)
          .pipe(
            Effect.map((session) =>
              session === null || session.archivedAt !== null ? null : apiValues(session),
            ),
          ),
      getTranscriptEvent: (eventId) =>
        getEvent(eventId).pipe(Effect.provideContext(transcriptContext), Effect.map(apiValues)),
      listTranscriptEvents: (sessionId, page) =>
        listEvents(sessionId, page).pipe(
          Effect.provideContext(transcriptContext),
          Effect.map(apiValues),
          Effect.mapError(
            () => new PluginCallFailed({ reason: `No session ${JSON.stringify(sessionId)}.` }),
          ),
        ),
      askApproval: runs.ask,
      sendMessage: (sessionId, text, sender) =>
        send(sessionId, text, sender).pipe(
          Effect.provideContext(sessionContext),
          Effect.map(apiValues),
          Effect.mapError((error) => new PluginCallFailed({ reason: reason(error) })),
        ),
      createSession: ({ projectPath, text, workingFolder, sender }) =>
        Effect.gen(function* () {
          const open = yield* (yield* ProjectStore).listOpen
          if (!open.projects.some((project) => project.path === projectPath)) {
            return yield* new PluginCallFailed({
              reason: `The project ${projectPath} is not open.`,
            })
          }
          if (text === null && workingFolder !== undefined) {
            return yield* new PluginCallFailed({
              reason: "workingFolder applies to the first message: give text too.",
            })
          }
          const session = yield* createSession(projectPath)
          // Before the tab shows the session to the user, who could send a message of their own.
          if (text !== null) {
            yield* forkFirstMessage(session.id, text, workingFolder, { sender })
          }
          // Before the tab: the window draws a tab only for a session it knows.
          yield* (yield* SessionFeed).publish(session.id)
          yield* addTab(session.id, projectPath)
          return apiValues(session)
        }).pipe(
          Effect.provideContext(sessionContext),
          Effect.mapError((error) =>
            error._tag === "PluginCallFailed"
              ? error
              : new PluginCallFailed({ reason: reason(error) }),
          ),
        ),
      pluginSettings: settings.pluginSettings,
      pluginSettingChanges: settings.changes.pipe(Stream.map((user) => user.pluginSettings ?? [])),
      setPluginSetting: (pluginId, key, value) =>
        setSetting(`${pluginId}.${key}`, value).pipe(
          Effect.provideContext(settingContext),
          Effect.mapError((error) => new PluginCallFailed({ reason: reason(error) })),
        ),
      openSubView: (sessionId, subView) =>
        openSubView(sessionId, subView).pipe(
          Effect.provideContext(subViewContext),
          Effect.andThen(tabPushes.publishSubViews(sessionId)),
          Effect.mapError((error) => new PluginCallFailed({ reason: reason(error) })),
        ),
      driveWebPage: (request) => webPages.drive(request),
    }
  }),
)
