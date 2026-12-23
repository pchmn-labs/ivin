import { Icon, Stack, Text, type SlotProps } from "@ivin/plugin-api/ui"
import { usePins } from "../hooks/use-pins.ts"
import { pinText } from "../rules/pin-text.ts"

// The turn's pins under its question, the question itself left out when pinned whole: its bubble shows the pin.
export function MarkCard({ sessionId, turn }: SlotProps["transcript.markCard"]) {
  const pins = usePins(sessionId).filter(
    (pin) =>
      pin.position >= turn.position &&
      (turn.end === null || pin.position < turn.end) &&
      !(pin.itemId === turn.id && pin.range === undefined),
  )
  if (pins.length === 0) return null
  return (
    <Stack gap={2}>
      {pins.map((pin) => (
        <Stack key={pin.id} direction="row" gap={1.5} align="baseline">
          <Text size="sm" tone="muted">
            <Icon name="pin-fill" size={12} />
          </Text>
          <Text size="sm" lines={2}>
            {pinText(pin)}
          </Text>
        </Stack>
      ))}
    </Stack>
  )
}
