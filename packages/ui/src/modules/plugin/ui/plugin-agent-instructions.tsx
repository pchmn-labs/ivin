import { Text } from "../../../core/components/text/text.tsx"
import "./plugin-review.css"

export function PluginAgentInstructions({ text }: { text: string | undefined }) {
  if (text === undefined) return null
  return (
    <section className="iv-plugin-review__section">
      <Text size="xs" tone="faint" weight="medium">
        Instructions for agents
      </Text>
      <Text as="p" size="xs" tone="muted" preWrap>
        {text}
      </Text>
    </section>
  )
}
