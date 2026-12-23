import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
} from "react"
import { Icon } from "@ivin/kit"
import "./tab.css"

type DataAttributes = { readonly [key: `data-${string}`]: string | undefined }

// The rest goes on the tab's frame, which a context menu or a card trigger wraps.
export interface TabProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "title" | "className" | "onSelect">, DataAttributes {
  readonly ref?: Ref<HTMLDivElement>
  // `bar`: the project's tab bar, whose tabs share its width; `row`: a row of view tabs.
  readonly look: "bar" | "row"
  readonly selected: boolean
  readonly focusable?: boolean
  // One of several tabs selected together, on screen or not.
  readonly inSelection?: boolean
  readonly icon: ReactNode
  // The icon's own accessible label, such as a session's status, joins the tab's name.
  readonly labelledIcon?: boolean
  readonly title: string
  // A faint word after the title, such as "diff".
  readonly detail?: string | null
  readonly hint?: string
  readonly badge?: ReactNode
  readonly unsaved?: boolean
  // Drawn in place of the title and its button, such as a rename field.
  readonly editor?: ReactNode | undefined
  // The icon stands for the tab: the title is for screen readers, and only a middle click closes it.
  readonly iconOnly?: boolean
  readonly className?: string
  readonly onSelect: (event: ReactMouseEvent) => void
  readonly onDoubleClick?: (() => void) | undefined
  // With none, the tab has no close button and a middle click does nothing.
  readonly close?: { readonly label: string; readonly onClose: () => void }
  readonly tabProps?: ButtonHTMLAttributes<HTMLButtonElement> & DataAttributes
}

export function Tab({
  look,
  selected,
  focusable = selected,
  inSelection = false,
  icon,
  labelledIcon = false,
  title,
  detail = null,
  hint,
  badge,
  unsaved = false,
  editor,
  iconOnly = false,
  className,
  onSelect,
  onDoubleClick,
  close,
  tabProps,
  ref,
  ...frameProps
}: TabProps) {
  const unsavedId = `${useId()}-unsaved`
  const frame = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (selected) frame.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [selected])
  const iconBox = (
    <span className="iv-tab__icon" aria-hidden={!labelledIcon || undefined}>
      {icon}
    </span>
  )
  return (
    <div
      {...frameProps}
      ref={(element) => {
        frame.current = element
        if (typeof ref === "function") return ref(element)
        if (ref) ref.current = element
      }}
      className={className === undefined ? "iv-tab" : `iv-tab ${className}`}
      role="presentation"
      data-look={look}
      data-selected={selected || undefined}
      data-in-selection={inSelection || undefined}
      data-closable={close === undefined || iconOnly ? undefined : ""}
      data-unsaved={unsaved || undefined}
      data-icon-only={iconOnly || undefined}
      onMouseDown={(event) => {
        // Stops the browser's middle-click autoscroll.
        if (event.button === 1) event.preventDefault()
        frameProps.onMouseDown?.(event)
      }}
      onAuxClick={(event) => {
        frameProps.onAuxClick?.(event)
        if (event.button !== 1 || close === undefined) return
        event.preventDefault()
        close.onClose()
      }}
    >
      {editor === undefined ? (
        <button
          {...tabProps}
          type="button"
          role="tab"
          className="iv-tab__tab"
          aria-selected={selected}
          aria-describedby={unsaved ? unsavedId : undefined}
          tabIndex={focusable ? 0 : -1}
          onClick={onSelect}
          onDoubleClick={onDoubleClick}
        >
          {iconBox}
          <span className="iv-tab__title" data-testid="tab-title" title={hint}>
            {title}
          </span>
          {detail !== null && (
            <>
              {/* No width in the flex row, but the tab's accessible name needs it: "README.md diff". */}{" "}
              <span className="iv-tab__detail">{detail}</span>
            </>
          )}
          {badge !== undefined && <span className="iv-tab__badge">{badge}</span>}
        </button>
      ) : (
        <span className="iv-tab__tab" role="presentation">
          {iconBox}
          {editor}
        </span>
      )}
      {unsaved && (
        <span id={unsavedId} className="iv-visually-hidden">
          Unsaved edits
        </span>
      )}
      {close !== undefined && !iconOnly && (
        // For the mouse, as in Chrome: the tab list holds only tabs.
        <button
          type="button"
          className="iv-tab__close"
          tabIndex={-1}
          aria-hidden
          aria-label={`Close ${close.label}`}
          data-testid="tab-close"
          onClick={close.onClose}
        >
          <span className="iv-tab__unsaved" aria-hidden />
          <Icon name="x" size={look === "bar" ? 14 : 12} />
        </button>
      )}
    </div>
  )
}

const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.altKey || event.metaKey || event.ctrlKey) return
  const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const current = tabs.indexOf(document.activeElement as HTMLButtonElement)
  const target = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: tabs.length - 1 }[
    event.key
  ]
  const next = target === undefined ? undefined : tabs[target]
  if (current < 0 || next === undefined || target === current) return
  event.preventDefault()
  next.focus()
  // With Shift held, a tab of the tab bar extends the selection instead of opening.
  next.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: event.shiftKey }),
  )
}

export function TabList({
  className,
  "aria-label": ariaLabel,
  children,
}: {
  readonly className?: string
  readonly "aria-label": string
  readonly children: ReactNode
}) {
  return (
    <div
      className={className === undefined ? "iv-tab-list" : `iv-tab-list ${className}`}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={moveFocus}
    >
      {children}
    </div>
  )
}
