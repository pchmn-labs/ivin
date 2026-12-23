import { IconButton, ListRow, Stack, Text } from "@ivin/plugin-api/ui"
import { pinText } from "../rules/pin-text.ts"
import type { Pin } from "../rules/pins.ts"

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

export function PinRow({
  pin,
  onJump,
  onRemove,
}: {
  pin: Pin
  onJump?: () => void
  onRemove?: () => void
}) {
  const meta = [
    pin.role === "user" ? "You" : "Agent",
    TIME.format(pin.at),
    ...(pin.range === undefined ? ["whole message"] : []),
  ].join(" · ")
  return (
    <ListRow
      data-testid="pin-row"
      body={
        <Stack gap={0}>
          <Text size="xs" tone="faint">
            {meta}
          </Text>
          <Text size="sm" lines={2}>
            {pinText(pin)}
          </Text>
        </Stack>
      }
      {...(onJump !== undefined && { onSelect: onJump })}
      {...(onRemove !== undefined && {
        actions: <IconButton icon="x" label="Unpin" size="sm" onClick={onRemove} />,
      })}
    />
  )
}
