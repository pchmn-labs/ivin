import { defineUi } from "@ivin/plugin-api/ui"
import { currentQuoteAct } from "./hooks/use-quote-act.ts"
import { quoteOfSelection } from "./rules/quote-of-selection.ts"
import { QuotesOverlay } from "./ui/quotes-overlay.tsx"

export const activate = defineUi((ctx) => {
  ctx.slots.add("window.overlay", QuotesOverlay, { name: "overlay" })

  ctx.transcriptActions.add({
    on: "message",
    title: "Quote",
    icon: "quote",
    run: ({ sessionId, item }) =>
      currentQuoteAct()(sessionId, { itemId: item.id, role: item.role, text: item.text }),
  })
  ctx.transcriptActions.add({
    on: "selection",
    title: "Quote selection",
    icon: "quote",
    run: (selection) => {
      const quote = quoteOfSelection(selection)
      if (quote !== null) currentQuoteAct()(selection.sessionId, quote)
    },
  })
})
