import { isOutsideSession, placementSettingKey, resolvePlacement } from "@ivin/contracts/plugin"
import { SessionNotFound } from "@ivin/contracts/session"
import { sameSubView, type SubView } from "@ivin/contracts/tab"
import type { ActionFailure, ViewParams, ViewPlacement } from "@ivin/plugin-api/ui"
import { Cause, Data, Effect, Exit } from "effect"
import { AtomRegistry } from "effect/reactivity"
import type { FedState } from "@ivin/state/fed-state"
import { serverRuntime } from "../../../core/server-client.ts"
import { openSessionsAtom } from "../../session/atoms/open-sessions.ts"
import { settingsWithPluginsAtom, watchedSettingsAtom } from "../../setting/atoms/settings.ts"
import { sideColumnOf } from "../../tab/atoms/get-side-column.ts"
import { openSideView } from "../../tab/atoms/open-side-view.ts"
import { openSubView } from "../../tab/atoms/open-sub-view.ts"
import { subViewsOf } from "../../tab/atoms/list-sub-views.ts"
import { tabsOf } from "../../tab/atoms/list-tabs.ts"
import { openPage } from "../../tab/atoms/open-page.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { settingsPageOpenAtom } from "../../setting/atoms/settings-page.ts"
import { inSideColumn } from "../../tab/rules/side-column.ts"
import { withSheetViewOpen } from "../rules/overlay-views.ts"
import type { DeclaredView } from "../rules/view-types.ts"
import { declaredViewsAtom } from "./registered-views.ts"
import { dialogViewOf, sheetViewsOf } from "./overlay-views.ts"
import { closeWindowView, windowViewAtom } from "./window-view.ts"

export class ViewNotDeclared extends Data.TaggedError("ViewNotDeclared")<{
  readonly view: string
}> {}

// `ctx.views.open` for a view outside any session, or `openOutsideSession` for a session's view.
export class WrongOpenMethod extends Data.TaggedError("WrongOpenMethod")<{
  readonly view: string
  readonly outsideSession: boolean
}> {}

export class NoProjectOpen extends Data.TaggedError("NoProjectOpen") {}

export interface OpenView {
  readonly sessionId: string
  readonly view: string
  readonly params: ViewParams
  readonly placement?: ViewPlacement | undefined
}

export const openViewAtom = serverRuntime.fn<OpenView>()(
  Effect.fnUntraced(function* ({ sessionId, view, params, placement }, get) {
    const registry = get.registry
    const session = registry.get(openSessionsAtom).find((s) => s.id === sessionId)
    if (session === undefined) return yield* new SessionNotFound({ sessionId })
    const declaration = registry.get(declaredViewsAtom).find((d) => d.id === view)
    if (declaration === undefined) return yield* new ViewNotDeclared({ view })
    if (declaration.placements.some(isOutsideSession)) {
      return yield* new WrongOpenMethod({ view, outsideSession: true })
    }
    const opened: SubView = { view, params }
    const { workingFolder } = session
    const sheet = sheetViewsOf(sessionId, workingFolder)
    const dialog = dialogViewOf(sessionId, workingFolder)

    // An equal view that is open already is selected where it is, whatever the placement.
    const subViews = subViewsOf(sessionId, workingFolder)
    const side = sideColumnOf(sessionId, workingFolder)
    yield* untilLoaded(registry, subViews)
    yield* untilLoaded(registry, side)
    const stored = registry.get(subViews.value)
    if (stored.subViews.some((open) => sameSubView(open, opened))) {
      return yield* openSubView(sessionId, workingFolder, opened)
    }
    if (inSideColumn(registry.get(side.value), opened)) {
      return yield* openSideView({ sessionId, workingFolder, view: opened })
    }
    if (registry.get(sheet).views.some((open) => sameSubView(open, opened))) {
      registry.set(sheet, withSheetViewOpen(registry.get(sheet), opened))
      return undefined
    }
    const shown = registry.get(dialog)
    if (shown !== null && sameSubView(shown, opened)) return undefined

    const where = yield* placementOf(registry, declaration, placement)
    if (where === "sheet") registry.set(sheet, withSheetViewOpen(registry.get(sheet), opened))
    else if (where === "dialog") registry.set(dialog, opened)
    else if (where === "side") yield* openSideView({ sessionId, workingFolder, view: opened })
    else yield* openSubView(sessionId, workingFolder, opened)
    return undefined
  }),
)

// A plugin may open a view as the window starts, before it knows which ones are open.
const untilLoaded = <A>(registry: AtomRegistry.AtomRegistry, state: FedState<A>) =>
  Effect.suspend(() =>
    registry.get(state.loaded)
      ? Effect.void
      : AtomRegistry.getResult(registry, state.status).pipe(Effect.ignore),
  )

export interface OpenOutsideSession {
  readonly view: string
  readonly params: ViewParams
  readonly placement?: ViewPlacement | undefined
}

export const openOutsideSessionAtom = serverRuntime.fn<OpenOutsideSession>()(
  Effect.fnUntraced(function* ({ view, params, placement }, get) {
    const registry = get.registry
    const declaration = registry.get(declaredViewsAtom).find((d) => d.id === view)
    if (declaration === undefined) return yield* new ViewNotDeclared({ view })
    if (!declaration.placements.some(isOutsideSession)) {
      return yield* new WrongOpenMethod({ view, outsideSession: false })
    }
    const opened: SubView = { view, params }
    const shown = registry.get(windowViewAtom)
    if (shown !== null && sameSubView(shown, opened)) return undefined
    const projectPath = registry.get(selectedProjectAtom)?.path ?? null
    const pages = projectPath === null ? [] : registry.get(tabsOf(projectPath).value).tabs
    const isPage = pages.some((tab) => tab.kind === "page" && sameSubView(tab.page, opened))
    const where = isPage ? "page" : yield* placementOf(registry, declaration, placement)
    if (where === "page" && projectPath === null) return yield* new NoProjectOpen()
    // Whatever covers the window goes, or the view would open out of sight.
    if (!(yield* Effect.promise(() => closeWindowView(registry)))) return undefined
    registry.set(settingsPageOpenAtom, false)
    if (where === "window") registry.set(windowViewAtom, opened)
    else yield* openPage(projectPath!, opened)
    return undefined
  }),
)

const placementOf = Effect.fnUntraced(function* (
  registry: AtomRegistry.AtomRegistry,
  declaration: DeclaredView,
  caller: ViewPlacement | undefined,
) {
  // The placement setting may not have arrived yet when a plugin opens a view as the window starts.
  yield* AtomRegistry.getResult(registry, watchedSettingsAtom).pipe(Effect.ignore)
  const setting =
    registry.get(settingsWithPluginsAtom).plugins[declaration.pluginId]?.[
      placementSettingKey(declaration.name)
    ]
  return resolvePlacement(declaration, setting, caller)
})

const failureOf = (
  exit: Exit.Exit<unknown, unknown>,
  describe: (error: unknown) => ActionFailure,
): ActionFailure | undefined =>
  Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)
    ? describe(Cause.squash(exit.cause))
    : undefined

// Runs the open and answers what the caller shows when it fails; undefined once it worked.
export const runOpenView = async (
  registry: AtomRegistry.AtomRegistry,
  request: OpenView,
  describe: (error: unknown) => ActionFailure,
): Promise<ActionFailure | undefined> => {
  registry.set(openViewAtom, request)
  const exit = await Effect.runPromiseExit(
    AtomRegistry.getResult(registry, openViewAtom, { suspendOnWaiting: true }),
  )
  return failureOf(exit, describe)
}

export const runOpenOutsideSession = async (
  registry: AtomRegistry.AtomRegistry,
  request: OpenOutsideSession,
  describe: (error: unknown) => ActionFailure,
): Promise<ActionFailure | undefined> => {
  registry.set(openOutsideSessionAtom, request)
  const exit = await Effect.runPromiseExit(
    AtomRegistry.getResult(registry, openOutsideSessionAtom, { suspendOnWaiting: true }),
  )
  return failureOf(exit, describe)
}
