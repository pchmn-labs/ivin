import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { RefreshOnCardOpen, RefreshOnFocus } from "./ui/refresh-prs.tsx"

const SettingsSection = lazy(() =>
  import("./ui/settings-section.tsx").then((m) => ({ default: m.SettingsSection })),
)

export const activate = defineUi((ctx) => {
  ctx.slots.add("settings.section", SettingsSection, { name: "settings" })
  ctx.slots.add("window.overlay", RefreshOnFocus, { name: "refreshOnFocus" })
  ctx.slots.add("session.card", RefreshOnCardOpen, { name: "refreshOnCardOpen" })
})
