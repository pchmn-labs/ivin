import { Icon } from "../../../core/components/icon/icon.tsx"
import { PastedTile } from "../../transcript/ui/pasted-text.tsx"
import { pastedLabel } from "../../transcript/rules/pasted-text.ts"
import "./draft-images.css"

export function DraftPastes({
  texts,
  hot,
  onHot,
  onOpen,
  onRemove,
}: {
  texts: ReadonlyArray<string>
  hot: number | null
  onHot: (index: number | null) => void
  onOpen: (text: string) => void
  onRemove: (index: number) => void
}) {
  if (texts.length === 0) return null
  return (
    <div className="iv-draft-images" data-testid="draft-pastes">
      {texts.map((text, index) => (
        <div key={index} className="iv-draft-images__item">
          <PastedTile
            text={text}
            hot={hot === index}
            onHot={(on) => onHot(on ? index : null)}
            onOpen={() => onOpen(text)}
          />
          <button
            type="button"
            className="iv-draft-images__remove"
            aria-label={`Remove the ${pastedLabel(text).toLowerCase()}`}
            onClick={() => onRemove(index)}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
