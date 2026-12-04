import { useAtomValue } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import type { IconName } from "../../../core/components/icon/icon.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { fileName } from "../../file/rules/file-name.ts"
import { fileIconsAtom } from "../../plugin/atoms/contributions.ts"
import { fileIconOf } from "../../plugin/rules/file-icon.ts"
import { liveKey, viewLivesAtom } from "../atoms/view-lives.ts"
import { subViewKey } from "../../tab/rules/sub-views.ts"
import { declaredViewsAtom, registeredViewsAtom } from "../atoms/registered-views.ts"
import { declaredViewOf, registeredViewOf, viewDetail, viewTitle } from "../rules/view-title.ts"

export function useViewLook(sessionId: string, view: SubView) {
  const registration = registeredViewOf(useAtomValue(registeredViewsAtom), view)
  const declaration = declaredViewOf(useAtomValue(declaredViewsAtom), view)
  const fileIcons = useAtomValue(fileIconsAtom)
  const live = useAtomValue(viewLivesAtom).get(liveKey(sessionId, subViewKey(view)))?.live
  const liveTitle = live?.title
  let icon = null
  try {
    icon = registration?.icon?.(view.params) ?? null
  } catch {
    icon = null
  }
  const path = view.params["path"]
  // A view of a file shows the icon of its type, as the Files tree does.
  const typeIcon =
    typeof path === "string"
      ? fileIconOf(fileIcons, { name: fileName(path), folder: false, open: false })
      : null
  const title = liveTitle ?? viewTitle(registration, declaration, view)
  const detail = liveTitle === undefined ? viewDetail(registration, view) : null
  return {
    rename: live?.rename,
    title,
    detail,
    // The title and its detail as one text, for a label or a dialog's title.
    label: detail === null ? title : `${title} ${detail}`,
    icon: icon ?? typeIcon ?? <Icon name={(declaration?.icon ?? "file") as IconName} size={14} />,
  }
}
