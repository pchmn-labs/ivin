import { usageTone } from "@ivin/plugin-api/ui"
import type { MeterCardProps } from "@ivin/plugin-api/ui"
import { useId } from "react"
import "./meter-card.css"

export type { MeterCardProps }

export function MeterCard({ meters, children, "data-testid": testId }: MeterCardProps) {
  const id = useId()
  return (
    <div className="iv-meter-card" data-testid={testId}>
      <div className="iv-meter-card__meters">
        {meters.map(({ label, value, valueLabel, detail }, index) => (
          <div className="iv-meter-card__meter" key={index}>
            <span className="iv-meter-card__label">{label}</span>
            <span className="iv-meter-card__value">{valueLabel}</span>
            <meter
              className="iv-meter-card__track"
              data-tone={usageTone(value)}
              aria-label={label}
              aria-describedby={detail !== undefined ? `${id}-${index}` : undefined}
              min={0}
              max={100}
              value={Math.min(100, Math.max(0, value))}
            />
            {detail !== undefined && (
              <span className="iv-meter-card__detail" id={`${id}-${index}`}>
                {detail}
              </span>
            )}
          </div>
        ))}
      </div>
      {children !== undefined && <div className="iv-meter-card__more">{children}</div>}
    </div>
  )
}
