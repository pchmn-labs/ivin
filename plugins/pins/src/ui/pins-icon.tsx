import { Icon } from "@ivin/plugin-api/ui"
import { usePins } from "../hooks/use-pins.ts"

// The count sits on the icon's corner, ringed in the ground so it reads apart from the pin.
export function PinsIcon({ sessionId }: { sessionId: string }) {
  const count = usePins(sessionId).length
  return (
    <span style={{ position: "relative", display: "flex" }}>
      <Icon name="pin" size={14} />
      {count > 0 && (
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            top: -5,
            right: -7,
            boxSizing: "border-box",
            minWidth: 12,
            height: 12,
            padding: "0 3px",
            borderRadius: "var(--iv-radius-pill)",
            background: "var(--iv-text-muted)",
            boxShadow: "0 0 0 1.5px var(--iv-bg)",
            color: "var(--iv-bg)",
            font: "600 9px/12px var(--iv-font-sans)",
            fontVariantNumeric: "tabular-nums",
            textAlign: "center",
          }}
        >
          {count}
        </span>
      )}
    </span>
  )
}
