import { useAtom } from "@effect/atom-react"
import { Button, IconButton, TextField } from "@ivin/kit"
import { Cause } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { installDraftAtom, installPluginAtom } from "../atoms/install-plugin.ts"
import { installFailure } from "../rules/install-failure.ts"
import { EMPTY_DRAFT, withUrl, type InstallDraft } from "../rules/install-source.ts"
import { InstallFailureLines } from "./install-failure-lines.tsx"
import "./install-plugin.css"

const NO_URL = { message: "Enter a git URL, such as https://github.com/owner/repository.git." }

// The fields that replace "Add a plugin from git" while a plugin is added.
export function InstallPluginLine({ onCancel }: { onCancel: () => void }) {
  const [saved, setDraft] = useAtom(installDraftAtom)
  const draft = saved ?? EMPTY_DRAFT
  const [result, install] = useAtom(installPluginAtom)
  const [noUrl, setNoUrl] = useState(false)
  const [hasRef, setHasRef] = useState(draft.ref !== "")
  const urlField = useRef<HTMLInputElement>(null)
  useEffect(() => urlField.current?.focus(), [])
  const busy = result.waiting
  const failure = noUrl
    ? NO_URL
    : !busy && AsyncResult.isFailure(result)
      ? installFailure(Cause.squash(result.cause))
      : null

  const edit = (next: InstallDraft) => {
    setNoUrl(false)
    install(Atom.Reset)
    if (next.ref !== "") setHasRef(true)
    setDraft(next)
  }
  const run = () => {
    if (busy) return
    if (draft.url.trim() === "") {
      setNoUrl(true)
      urlField.current?.focus()
      return
    }
    const spread = withUrl(draft, draft.url)
    edit(spread)
    install(spread)
  }
  const cancel = () => {
    if (busy) return
    install(Atom.Reset)
    setDraft(null)
    onCancel()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault()
      run()
    }
    if (event.key === "Escape") {
      event.stopPropagation()
      cancel()
    }
  }
  // Read-only rather than disabled, which would drop the focus while git runs.
  const shared = { spellCheck: false, autoCapitalize: "off", readOnly: busy, onKeyDown }
  return (
    <div className="iv-install-plugin">
      <div className="iv-install-plugin__fields">
        <TextField
          {...shared}
          ref={urlField}
          className="iv-install-plugin__url"
          label="Git URL"
          placeholder="Git URL"
          value={draft.url}
          onChange={(event) => {
            const url = event.target.value
            // Text still being typed is spread on Install: half a link already reads as a link.
            const pasted = (event.nativeEvent as InputEvent).inputType === "insertFromPaste"
            edit(pasted ? withUrl(draft, url) : { ...draft, url })
          }}
        />
        <TextField
          {...shared}
          className="iv-install-plugin__folder"
          label="Folder"
          placeholder="Folder (optional)"
          value={draft.path}
          onChange={(event) => edit({ ...draft, path: event.target.value })}
        />
        {hasRef && (
          <TextField
            {...shared}
            className="iv-install-plugin__ref"
            label="Branch or tag"
            value={draft.ref}
            onChange={(event) => edit({ ...draft, ref: event.target.value })}
          />
        )}
        <span className="iv-install-plugin__end">
          <Button size="sm" variant="primary" disabled={busy} onClick={run}>
            {busy ? "Installing…" : "Install"}
          </Button>
          <IconButton icon="x" size="sm" label="Cancel" disabled={busy} onClick={cancel} />
        </span>
      </div>
      {failure !== null && <InstallFailureLines failure={failure} />}
    </div>
  )
}
