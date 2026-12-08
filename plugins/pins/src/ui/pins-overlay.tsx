import { useCommandHandler, useSelectedSessionId, type NotifyOptions } from "@ivin/plugin-api/ui"
import { currentActs, lastJumpedPin, useProvideActs } from "../hooks/use-acts.ts"
import { usePins } from "../hooks/use-pins.ts"
import { stepPin } from "../rules/pins.ts"

export function PinsOverlay({ notify }: { notify: (notification: NotifyOptions) => void }) {
  useProvideActs()
  const sessionId = useSelectedSessionId()
  return sessionId === null ? null : <StepCommands sessionId={sessionId} notify={notify} />
}

function StepCommands({
  sessionId,
  notify,
}: {
  sessionId: string
  notify: (notification: NotifyOptions) => void
}) {
  const pins = usePins(sessionId)
  const step = (by: 1 | -1) => {
    const pin = stepPin(pins, lastJumpedPin(sessionId), by)
    if (pin === undefined) return
    void currentActs()
      .jump(sessionId, pin)
      .then((failure) => failure && notify({ message: failure }))
  }
  useCommandHandler("pins.next", () => step(1), pins.length > 0)
  useCommandHandler("pins.previous", () => step(-1), pins.length > 0)
  return null
}
