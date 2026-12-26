import type { WebPageAgent } from "@ivin/plugin-api/ui"
import { useEffect, useRef, useState } from "react"
import { IconButton, Icon, TextField } from "@ivin/kit"
import { addressOf, addressParts } from "../rules/web-address.ts"
import "./web-page-bar.css"

export interface WebPageBarProps {
  readonly url: string
  // Shown in place of the address.
  readonly agent: WebPageAgent | null
  readonly loading: boolean
  readonly canGoBack: boolean
  readonly canGoForward: boolean
  readonly onBack: () => void
  readonly onForward: () => void
  readonly onReload: () => void
  readonly onStop: () => void
  readonly onNavigate: (url: string) => void
  readonly onOpenOutside: () => void
}

function AddressField({
  url,
  onNavigate,
  onDone,
}: {
  url: string
  onNavigate: (url: string) => void
  onDone: () => void
}) {
  const [draft, setDraft] = useState(url)
  const [invalid, setInvalid] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [])
  return (
    <TextField
      ref={input}
      size="sm"
      className="iv-web-page-bar__field"
      label="Address"
      placeholder="Enter an address"
      spellCheck={false}
      value={draft}
      aria-invalid={invalid}
      onChange={(event) => {
        setDraft(event.target.value)
        setInvalid(false)
      }}
      onBlur={onDone}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          const address = addressOf(draft)
          if (address === null) return setInvalid(true)
          onNavigate(address)
          onDone()
        } else if (event.key === "Escape") {
          // The dialog around the page would close on this Escape too.
          event.stopPropagation()
          onDone()
        }
      }}
    />
  )
}

export function WebPageBar(props: WebPageBarProps) {
  const { url, loading } = props
  const blank = url === ""
  const [editing, setEditing] = useState(blank)
  const { host, rest } = addressParts(url)
  return (
    <div className="iv-web-page-bar" data-agent={props.agent !== null || undefined}>
      <IconButton
        icon="arrow-left"
        label="Back"
        size="sm"
        disabled={!props.canGoBack}
        onClick={props.onBack}
      />
      <IconButton
        icon="arrow-right"
        label="Forward"
        size="sm"
        disabled={!props.canGoForward}
        onClick={props.onForward}
      />
      {loading ? (
        <IconButton icon="x" label="Stop" size="sm" onClick={props.onStop} />
      ) : (
        <IconButton
          icon="restart"
          label="Reload"
          size="sm"
          disabled={blank}
          onClick={props.onReload}
        />
      )}
      <span className="iv-web-page-bar__mark">
        <Icon
          name={loading ? "loader" : "globe"}
          size={14}
          {...(loading && { label: "Loading" })}
        />
      </span>
      {editing ? (
        <AddressField url={url} onNavigate={props.onNavigate} onDone={() => setEditing(false)} />
      ) : props.agent !== null ? (
        <span className="iv-web-page-bar__address iv-web-page-bar__agent" role="status" title={url}>
          <Icon name="robot" size={14} />
          <span>Agent</span>
          {props.agent.action !== null && (
            <span className="iv-web-page-bar__agent-action">{props.agent.action}</span>
          )}
        </span>
      ) : (
        <button
          type="button"
          className="iv-web-page-bar__address"
          aria-label={blank ? "Enter an address" : `Address: ${url}. Edit`}
          title={url}
          onClick={() => setEditing(true)}
        >
          {blank ? (
            <span className="iv-web-page-bar__rest">Enter an address</span>
          ) : (
            <>
              <span className="iv-web-page-bar__host">{host}</span>
              <span className="iv-web-page-bar__rest">{rest}</span>
            </>
          )}
        </button>
      )}
      <IconButton
        icon="external-link"
        label="Open in default browser"
        size="sm"
        disabled={blank}
        onClick={props.onOpenOutside}
      />
    </div>
  )
}
