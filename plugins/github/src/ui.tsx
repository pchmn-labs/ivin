import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { ISSUE_REFERENCE, ISSUE_URL, REPOSITORY_REFERENCE } from "./rules/issue-reference.ts"
import { useReferenceCompletion } from "./hooks/use-reference-completion.tsx"

const SettingsSection = lazy(() =>
  import("./ui/settings-section.tsx").then((m) => ({ default: m.SettingsSection })),
)
const OnboardingStep = lazy(() =>
  import("./ui/onboarding-step.tsx").then((m) => ({ default: m.OnboardingStep })),
)
const IssueReferenceChip = lazy(() =>
  import("./ui/issue-reference-chip.tsx").then((m) => ({ default: m.IssueReferenceChip })),
)
const RefreshOnFocus = lazy(() =>
  import("./ui/refresh-prs.tsx").then((m) => ({ default: m.RefreshOnFocus })),
)
const RefreshOnCardOpen = lazy(() =>
  import("./ui/refresh-prs.tsx").then((m) => ({ default: m.RefreshOnCardOpen })),
)

export const activate = defineUi((ctx) => {
  ctx.slots.add("settings.section", SettingsSection, { name: "settings" })
  ctx.slots.add("onboarding.step", OnboardingStep, {
    name: "onboarding",
    title: "GitHub",
    description: "Shows each session's pull request and its checks.",
  })
  ctx.slots.add("window.overlay", RefreshOnFocus, { name: "refreshOnFocus" })
  ctx.slots.add("session.card", RefreshOnCardOpen, { name: "refreshOnCardOpen" })
  ctx.textReferences.add({ pattern: ISSUE_REFERENCE, component: IssueReferenceChip })
  ctx.textReferences.add({ pattern: ISSUE_URL, component: IssueReferenceChip })
  ctx.textReferences.add({ pattern: REPOSITORY_REFERENCE, component: IssueReferenceChip })
  ctx.completions.add(useReferenceCompletion)
})
