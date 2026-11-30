import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import { useContext, useEffect } from "react"
import { subViewsOf } from "../../tab/atoms/list-sub-views.ts"
import { subViewKey } from "../../tab/rules/sub-views.ts"
import { dialogViewOf, sheetViewsOf } from "../atoms/overlay-views.ts"
import { registeredViewsAtom } from "../atoms/registered-views.ts"
import { liveKey, viewLivesAtom } from "../atoms/view-lives.ts"
import { registeredViewOf } from "../rules/view-title.ts"
import type { RegisteredView } from "../rules/view-types.ts"

type UseLive = NonNullable<RegisteredView["useLive"]>

function PublishLive({
  sessionId,
  view,
  useLive,
}: {
  sessionId: string
  view: SubView
  useLive: UseLive
}) {
  const registry = useContext(RegistryContext)
  const live = useLive({ sessionId, params: view.params })
  const key = liveKey(sessionId, subViewKey(view))
  useEffect(() => {
    registry.set(viewLivesAtom, new Map(registry.get(viewLivesAtom)).set(key, { sessionId, live }))
  }, [registry, key, sessionId, live])
  useEffect(
    () => () => {
      const next = new Map(registry.get(viewLivesAtom))
      next.delete(key)
      registry.set(viewLivesAtom, next)
    },
    [registry, key],
  )
  return null
}

// Calls each open view's `useLive` hook, since a view that is not on screen is not mounted.
export function ViewLives({
  sessionId,
  workingFolder,
}: {
  sessionId: string
  workingFolder: string
}) {
  const registered = useAtomValue(registeredViewsAtom)
  const { subViews } = useAtomValue(subViewsOf(sessionId, workingFolder).value)
  const { views: sheet } = useAtomValue(sheetViewsOf(sessionId, workingFolder))
  const dialog = useAtomValue(dialogViewOf(sessionId, workingFolder))
  const open = [...subViews, ...sheet, ...(dialog === null ? [] : [dialog])]
  return open.map((view) => {
    const useLive = registeredViewOf(registered, view)?.useLive
    return useLive === undefined ? null : (
      <PublishLive key={subViewKey(view)} sessionId={sessionId} view={view} useLive={useLive} />
    )
  })
}
