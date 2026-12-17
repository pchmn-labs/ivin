import { CodeBlock, Stack, Text, useTranscriptItems } from "@ivin/plugin-api/ui"
import type { ViewProps } from "@ivin/plugin-api/ui"
import { pastedTexts } from "../rules/pasted-texts.ts"

// `text` for a draft's paste; `itemId` and `index` for one in a sent message, read from its item.
export function PastedTextView({ sessionId, params }: ViewProps) {
  const { itemId, index } = params
  const items = useTranscriptItems(sessionId, typeof itemId === "string" ? [itemId] : [])
  if (typeof params.text === "string") return <PastedText text={params.text} />
  if (items === undefined) return null
  const item = items[0]
  const text =
    item?.type === "message" && typeof index === "number"
      ? pastedTexts(item.text)[index]
      : undefined
  if (text === undefined)
    return (
      <Text size="sm" tone="muted">
        This pasted text is no longer in the session.
      </Text>
    )
  return <PastedText text={text} />
}

function PastedText({ text }: { text: string }) {
  const lines = text.replace(/\n$/, "").split("\n").length
  return (
    <Stack gap={2}>
      <Text size="sm" tone="faint">
        {lines > 1
          ? `${lines.toLocaleString("en-US")} lines`
          : `${text.length.toLocaleString("en-US")} characters`}
      </Text>
      <CodeBlock text={text} unbounded />
    </Stack>
  )
}
