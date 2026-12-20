import { createElement } from "react"
import type { ComponentType } from "react"
import { useHost } from "../host-context.ts"
import type { HostComponents } from "./host-components.ts"

export const hostComponent =
  <P extends object>(pick: (components: HostComponents) => ComponentType<P>) =>
  (props: P) =>
    createElement(pick(useHost().components), props)
