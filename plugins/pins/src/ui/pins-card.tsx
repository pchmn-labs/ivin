import { EmptyMessage, Stack, Text, type NotifyOptions } from "@ivin/plugin-api/ui"
import { currentActs } from "../hooks/use-acts.ts"
import { usePins } from "../hooks/use-pins.ts"
import { PinRow } from "./pin-row.tsx"

export default function PinsCard({
  sessionId,
  close,
  notify,
}: {
  sessionId: string
  close: () => void
  notify: (notification: NotifyOptions) => void
}) {
  const pins = usePins(sessionId)
  const fail = (failure: string | undefined) => failure && notify({ message: failure })
  return (
    <Stack gap={0}>
      <Stack inset={2}>
        <Text size="xs" tone="faint">
          {pins.length === 0 ? "Pins" : `Pins · ${pins.length}`}
        </Text>
      </Stack>
      {pins.length === 0 ? (
        <EmptyMessage>
          No pins yet. Pin a message from the row under it, or a part of one from the menu of the
          text you select.
        </EmptyMessage>
      ) : (
        <div role="list" style={{ maxHeight: 360, overflowY: "auto" }}>
          {pins.map((pin) => (
            <div role="listitem" key={pin.id}>
              <PinRow
                pin={pin}
                onJump={() => {
                  close()
                  void currentActs().jump(sessionId, pin).then(fail)
                }}
                onRemove={() =>
                  void currentActs()
                    .run("pins.remove", { id: pin.id })
                    .catch(() => notify({ message: "The pin could not be removed." }))
                }
              />
            </div>
          ))}
        </div>
      )}
    </Stack>
  )
}
