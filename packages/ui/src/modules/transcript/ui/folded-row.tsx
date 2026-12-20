import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import type { ReactNode } from "react"
import { Disclosure } from "../../../core/components/disclosure/disclosure.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { foldOf, setFoldAtom } from "../atoms/folds.ts"
import { foldedRowSummary } from "../rules/filter-rows.ts"

export function FoldedRow({
  sessionId,
  item,
  children,
}: {
  sessionId: string
  item: TranscriptItem
  children: ReactNode
}) {
  const key = `filter:${item.id}`
  const open = useAtomValue(foldOf(sessionId)(key)) ?? false
  const setFold = useAtomSet(setFoldAtom)
  return (
    <Disclosure
      variant="row"
      data-testid="folded-row"
      open={open}
      onOpenChange={(next) => setFold({ sessionId, key, open: next })}
      summary={
        <Text size="sm" tone="muted" lines={1}>
          {foldedRowSummary(item)}
        </Text>
      }
    >
      {children}
    </Disclosure>
  )
}
