import type { ViewDeclaration } from "@ivin/contracts/plugin"
import type { OutsideSessionViewOptions, ViewOptions } from "@ivin/plugin-api/ui"

export interface DeclaredView extends ViewDeclaration {
  // "<plugin id>/<view name>"
  readonly id: string
  readonly pluginId: string
}

export interface RegisteredView extends Partial<Pick<ViewOptions, "title" | "detail" | "icon">> {
  readonly id: string
  readonly pluginId: string
  readonly component: ViewOptions["component"] | OutsideSessionViewOptions["component"]
  readonly useLive?: ViewOptions["useLive"] | OutsideSessionViewOptions["useLive"]
}
