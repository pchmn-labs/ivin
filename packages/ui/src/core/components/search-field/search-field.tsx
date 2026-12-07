import type { SearchFieldProps, SearchFieldToggle } from "@ivin/plugin-api/ui"
import { useId } from "react"
import { Icon } from "../icon/icon.tsx"
import "../text-field/text-field.css"
import "./search-field.css"

export type { SearchFieldProps }

const TOGGLES: Record<SearchFieldToggle["kind"], { label: string; glyph: string }> = {
  matchCase: { label: "Match case", glyph: "Aa" },
  wholeWord: { label: "Match whole word", glyph: "ab" },
  regex: { label: "Use regular expression", glyph: ".*" },
}

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  autoFocus,
  onBlur,
  onEscape,
  size = "sm",
  magnifier = true,
  toggles = [],
  invalid,
}: SearchFieldProps) {
  const invalidId = useId()
  const field = (
    <label
      className="iv-field iv-field--sm iv-search-field"
      data-size={size}
      data-invalid={invalid !== undefined || undefined}
    >
      {magnifier && <Icon name="search" size={12} />}
      <input
        className="iv-search-field__input"
        type="text"
        aria-label={label}
        aria-invalid={invalid !== undefined || undefined}
        aria-describedby={invalid === undefined ? undefined : invalidId}
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return
          // Kept from the window's keybindings, where Escape stops the agent.
          event.preventDefault()
          if (value !== "") onChange("")
          else onEscape?.()
        }}
      />
      {toggles.length > 0 && (
        <span className="iv-search-field__toggles">
          {toggles.map((toggle) => (
            <button
              key={toggle.kind}
              type="button"
              className="iv-search-field__toggle"
              data-kind={toggle.kind}
              aria-label={TOGGLES[toggle.kind].label}
              title={TOGGLES[toggle.kind].label}
              aria-pressed={toggle.pressed}
              // The text keeps the focus, so typing goes on after a click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => toggle.onChange(!toggle.pressed)}
            >
              {TOGGLES[toggle.kind].glyph}
            </button>
          ))}
        </span>
      )}
    </label>
  )
  if (invalid === undefined) return field
  return (
    <span className="iv-search-field__with-message">
      {field}
      <span id={invalidId} className="iv-search-field__invalid" role="alert">
        {invalid}
      </span>
    </span>
  )
}
