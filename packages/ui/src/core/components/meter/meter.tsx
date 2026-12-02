import type { MeterProps } from "@ivin/plugin-api/ui"
import "./meter.css"

export type { MeterProps }

export function Meter({ label, value, valueLabel, detail }: MeterProps) {
  const percent = Math.min(100, Math.max(0, value))
  return (
    <div className="iv-meter">
      <span className="iv-meter__label">{label}</span>
      <meter className="iv-meter__track" aria-label={label} min={0} max={100} value={percent} />
      <span className="iv-meter__value">{valueLabel}</span>
      <span className="iv-meter__detail">{detail}</span>
    </div>
  )
}
