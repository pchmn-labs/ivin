import { placementSettingKey, resolvePlacement } from "@ivin/contracts/plugin"
import { sameSubView, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { listViews } from "../../plugin/usecases/list-views.ts"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { getSideColumn } from "./get-side-column.ts"
import { listSubViews } from "./list-sub-views.ts"
import { openSideView } from "./open-side-view.ts"
import { openSubView } from "./open-sub-view.ts"

const opensInSideColumn = (view: string) =>
  Effect.gen(function* () {
    const declaration = (yield* listViews).find((declared) => declared.view === view)
    if (declaration === undefined) return false
    const pluginId = view.slice(0, view.indexOf("/"))
    const key = placementSettingKey(declaration.name)
    const setting = (yield* (yield* CurrentSettings).pluginSettings).find(
      (candidate) => candidate.pluginId === pluginId && candidate.key === key,
    )
    return resolvePlacement(declaration, setting?.value) === "side"
  })

// The sheet and dialogs live in the window only, so a view placed there opens as a sub-view.
export const openPluginView = (sessionId: string, view: SubView) =>
  Effect.gen(function* () {
    const { subViews } = yield* listSubViews(sessionId)
    const { views } = yield* getSideColumn(sessionId)
    const side =
      views.some((open) => sameSubView(open.view, view)) ||
      (!subViews.some((open) => sameSubView(open, view)) && (yield* opensInSideColumn(view.view)))
    if (side) yield* openSideView(sessionId, view)
    else yield* openSubView(sessionId, view)
  })
