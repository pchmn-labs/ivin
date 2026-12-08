import { lazy } from "react"
import { defineUi, type TranscriptMessage } from "@ivin/plugin-api/ui"
import { currentActs } from "./hooks/use-acts.ts"
import { usePins } from "./hooks/use-pins.ts"
import { excerptOf, partsOf, pinArgs, wholePin, type PinData } from "./rules/pins.ts"
import { MarkCard } from "./ui/mark-card.tsx"
import { PinsOverlay } from "./ui/pins-overlay.tsx"

const PinsCard = lazy(() => import("./ui/pins-card.tsx"))

const wholeOf = ({ item }: TranscriptMessage): PinData => ({
  itemId: item.id,
  position: item.position,
  role: item.role,
  at: item.at,
  excerpt: excerptOf(item.text),
})

export const activate = defineUi((ctx) => {
  ctx.slots.add("window.overlay", () => <PinsOverlay notify={ctx.notify} />, { name: "overlay" })
  ctx.slots.add("transcript.markCard", MarkCard, { name: "mark-card" })

  ctx.transcriptActions.add({
    on: "message",
    title: "Pin",
    icon: "pin",
    pressed: { title: "Unpin", icon: "pin-fill" },
    usePressed: ({ sessionId, item }) => wholePin(usePins(sessionId), item.id) !== undefined,
    run: (message) =>
      currentActs().run("pins.toggle", pinArgs(message.sessionId, [wholeOf(message)])),
  })
  ctx.transcriptActions.add({
    on: "selection",
    title: "Pin selection",
    icon: "pin",
    run: async ({ sessionId, parts }) => {
      if (parts.length === 0) {
        ctx.notify({
          kind: "info",
          message: "Only the text of your messages and of the agent's answers can be pinned.",
        })
        return
      }
      // The pinned part then shows as pinned, not as selected.
      document.getSelection()?.removeAllRanges()
      const at = Date.now()
      await currentActs().run(
        "pins.add",
        pinArgs(
          sessionId,
          parts.map(({ itemId, position, role, start, end, text }) => ({
            itemId,
            position,
            role,
            at,
            range: { start, end, text },
          })),
        ),
      )
    },
  })

  ctx.transcriptMarks.add({
    useMarked: (sessionId) =>
      usePins(sessionId).map((pin) => ({ id: pin.itemId, position: pin.position })),
  })
  ctx.messageMarks.add({
    useMark: (sessionId, itemId) => {
      const pin = wholePin(usePins(sessionId), itemId)
      if (pin === undefined) return null
      return {
        icon: "pin-fill",
        label: "Unpin",
        run: () => currentActs().run("pins.remove", { id: pin.id }),
      }
    },
  })
  ctx.highlights.add({
    useRanges: (sessionId, itemId) =>
      partsOf(usePins(sessionId), itemId).map((pin) => ({
        ...pin.range!,
        action: {
          title: "Unpin",
          icon: "pin-slash",
          run: () => currentActs().run("pins.remove", { id: pin.id }),
        },
      })),
  })

  ctx.sessionActions.add({
    title: "Pins",
    icon: "pin",
    useCount: (sessionId) => usePins(sessionId).length,
    order: 10,
    card: ({ sessionId, close }) => (
      <PinsCard sessionId={sessionId} close={close} notify={ctx.notify} />
    ),
  })
  ctx.commands.register("pins.next", { title: "Next pin", run: () => undefined })
  ctx.commands.register("pins.previous", { title: "Previous pin", run: () => undefined })
})
