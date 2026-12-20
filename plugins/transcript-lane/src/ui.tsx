import { SessionActions, TurnMarks, defineUi } from "@ivin/plugin-api/ui"

export const activate = defineUi((ctx) => {
  ctx.slots.add("transcript.right", SessionActions, { name: "session-actions", order: -10 })
  ctx.slots.add("transcript.right", TurnMarks, { name: "marks", order: 0 })
})
