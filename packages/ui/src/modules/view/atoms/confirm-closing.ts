import type { SubView } from "@ivin/contracts/tab"
import type { ViewClosing } from "@ivin/plugin-api/ui"
import type { AtomRegistry } from "effect/reactivity"
import { subViewKey } from "../../tab/rules/sub-views.ts"
import { askToClose } from "./close-confirmation.ts"
import { liveKey, viewLivesAtom } from "./view-lives.ts"

// Read before the view closes: it is gone from the published closings once it has.
// `owner` as in `PublishedLive`.
export const closingOf = (
  registry: AtomRegistry.AtomRegistry,
  owner: string,
  view: SubView,
): ViewClosing | undefined =>
  registry.get(viewLivesAtom).get(liveKey(owner, subViewKey(view)))?.live.closing

export const confirmViewClosing = async (
  registry: AtomRegistry.AtomRegistry,
  owner: string,
  view: SubView,
): Promise<boolean> => {
  const confirmation = closingOf(registry, owner, view)?.confirmation
  return confirmation == null || (await askToClose(registry, confirmation))
}

// Asks, one view after another, about every view of the session that wants to; false at the first refusal.
export const confirmClosingAllViews = async (
  registry: AtomRegistry.AtomRegistry,
  sessionId: string,
): Promise<boolean> => {
  const own = [...registry.get(viewLivesAtom).values()].filter(
    (published) => published.owner === sessionId,
  )
  for (const { live } of own) {
    const closing = live.closing
    if (closing?.confirmation != null && !(await askToClose(registry, closing.confirmation)))
      return false
  }
  return true
}

// False when the user refused the view's close confirmation, and nothing closed.
export const closeAfterConfirming = async (
  registry: AtomRegistry.AtomRegistry,
  owner: string,
  view: SubView,
  close: () => unknown,
): Promise<boolean> => {
  if (!(await confirmViewClosing(registry, owner, view))) return false
  const closing = closingOf(registry, owner, view)
  await close()
  closing?.onClose?.()
  return true
}
