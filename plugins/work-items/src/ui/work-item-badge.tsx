import { Stack, StatusTile, Text, type Session } from "@ivin/plugin-api/ui"
import { useWorkItems } from "../hooks/use-work-items.ts"
import { badgeOf } from "../rules/work-items.ts"

export function WorkItemBadge({ session }: { session: Session }) {
  const badge = badgeOf(useWorkItems(session.id))
  if (badge === null) return null
  return (
    <Stack direction="row" gap={1} align="center">
      <StatusTile {...badge.tile} />
      {badge.others > 0 && (
        <Text size="xs" weight="medium" tone="faint">
          +{badge.others}
        </Text>
      )}
    </Stack>
  )
}
