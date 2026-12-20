import { defineUi } from "@ivin/plugin-api/ui"
import { TabBarBody } from "./ui/tab-bar-body.tsx"

declare module "@ivin/plugin-api/ui" {
  interface SlotProps {
    // After the new session button.
    "default-tab-bar.end": Record<string, never>
  }
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("tabBar.body", TabBarBody)
})
