import { RegistryContext } from "@effect/atom-react"
import { useContext } from "react"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { openViewFailure } from "../../tab/rules/sub-view-failure.ts"
import { runOpenView } from "../../view/atoms/open-view.ts"
import { pastedLabel, pastedSize } from "../rules/pasted-text.ts"
import "./pasted-text.css"

const PASTED_TEXT_VIEW = "messages/pasted-text"

export const useOpenPastedText = (sessionId: string) => {
  const registry = useContext(RegistryContext)
  // From a sent message, the view reads the text from its item rather than carry a copy.
  return async (text: string, from?: { readonly itemId: string; readonly index: number }) => {
    const failure = await runOpenView(
      registry,
      { sessionId, view: PASTED_TEXT_VIEW, params: from ?? { text } },
      (error) => openViewFailure(error, PASTED_TEXT_VIEW),
    )
    if (failure !== undefined) notify({ message: failure.text })
  }
}

interface HotProps {
  readonly hot: boolean
  readonly onHot: (hot: boolean) => void
}

export function PastedMarker({
  text,
  hot,
  onHot,
  onOpen,
}: HotProps & { text: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="iv-paste-marker"
      data-hot={hot || undefined}
      aria-label={`View the ${pastedLabel(text).toLowerCase()}`}
      onClick={onOpen}
      onPointerEnter={() => onHot(true)}
      onPointerLeave={() => onHot(false)}
      onFocus={() => onHot(true)}
      onBlur={() => onHot(false)}
    >
      <Icon name="file" size={12} />
      {pastedLabel(text)}
    </button>
  )
}

export function PastedTile({
  text,
  hot,
  onHot,
  onOpen,
}: HotProps & { text: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="iv-paste-tile"
      data-hot={hot || undefined}
      aria-label={`View the ${pastedLabel(text).toLowerCase()}`}
      onClick={onOpen}
      onPointerEnter={() => onHot(true)}
      onPointerLeave={() => onHot(false)}
      onFocus={() => onHot(true)}
      onBlur={() => onHot(false)}
    >
      <span className="iv-paste-tile__text" aria-hidden="true">
        {text.slice(0, 600)}
      </span>
      <span className="iv-paste-tile__label">{pastedSize(text)}</span>
    </button>
  )
}
