import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { useReferenceCompletion } from "./hooks/use-reference-completion.tsx"

const SettingsSection = lazy(() =>
  import("./ui/settings-section.tsx").then((m) => ({ default: m.SettingsSection })),
)
const RefreshOnFocus = lazy(() =>
  import("./ui/refresh-prs.tsx").then((m) => ({ default: m.RefreshOnFocus })),
)
const RefreshOnCardOpen = lazy(() =>
  import("./ui/refresh-prs.tsx").then((m) => ({ default: m.RefreshOnCardOpen })),
)

export const activate = defineUi((ctx) => {
  ctx.slots.add("settings.section", SettingsSection, { name: "settings" })
  ctx.slots.add("window.overlay", RefreshOnFocus, { name: "refreshOnFocus" })
  ctx.slots.add("session.card", RefreshOnCardOpen, { name: "refreshOnCardOpen" })
  ctx.completions.add(useReferenceCompletion)
})
