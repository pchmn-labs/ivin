import { PreviewCard } from "@base-ui/react/preview-card"
import type { ReferenceChipProps } from "@ivin/plugin-api/ui"
import { ReferenceSummary } from "./reference-summary.tsx"

export function ReferenceCardPopup({
  card,
  icon,
  tone,
}: Pick<ReferenceChipProps, "card" | "icon" | "tone">) {
  return (
    <PreviewCard.Portal>
      <PreviewCard.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={8}>
        <PreviewCard.Popup className="iv-reference-card" aria-label={card.title}>
          <ReferenceSummary icon={icon} tone={tone} card={card} />
        </PreviewCard.Popup>
      </PreviewCard.Positioner>
    </PreviewCard.Portal>
  )
}
