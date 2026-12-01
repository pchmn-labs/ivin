import { CodeBlock, Stack, Text } from "@ivin/plugin-api/ui"
import type { ViewProps } from "@ivin/plugin-api/ui"

export function PastedTextView({ params }: ViewProps) {
  const text = typeof params.text === "string" ? params.text : ""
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
