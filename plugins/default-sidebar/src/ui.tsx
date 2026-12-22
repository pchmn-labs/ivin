import { defineUi } from "@ivin/plugin-api/ui"
import { SidebarBody } from "./ui/sidebar-body.tsx"

declare module "@ivin/plugin-api/ui" {
  interface SlotProps {
    // Under the shown panel, in its scrolling area.
    "default-sidebar.panel-end": Record<string, never>
  }
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("sidebar.body", SidebarBody)
})
