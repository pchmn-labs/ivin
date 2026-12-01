import { PreviewCard } from "@base-ui/react/preview-card"
import type { ReferenceChipProps } from "@ivin/plugin-api/ui"
import { Icon } from "../icon/icon.tsx"
import { ReferenceCardPopup } from "./reference-card-popup.tsx"
import "../../theme/tones.css"
import "./reference-chip.css"

export function ReferenceChip({ icon, tone, label, href, card }: ReferenceChipProps) {
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        delay={300}
        closeDelay={150}
        href={href}
        className="iv-reference-chip"
        data-tone={tone}
      >
        <Icon name={icon} size={12} />
        {label}
      </PreviewCard.Trigger>
      <ReferenceCardPopup card={card} icon={icon} tone={tone} />
    </PreviewCard.Root>
  )
}
