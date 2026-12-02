import { defineUi } from "@ivin/plugin-api/ui"
import { WorkItemBadge } from "./ui/work-item-badge.tsx"
import { WorkItemCard } from "./ui/work-item-card.tsx"

export const activate = defineUi((ctx) => {
  ctx.slots.add("session.badge", WorkItemBadge, { name: "badge" })
  ctx.slots.add("session.card", WorkItemCard, { name: "card" })
})
