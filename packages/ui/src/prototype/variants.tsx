import { useRef, useState, type ComponentType, type KeyboardEvent } from "react"
import { ActionSheet } from "../core/components/action-sheet/action-sheet.tsx"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Tooltip } from "../core/components/tooltip/tooltip.tsx"
import "../modules/session/ui/composer-frame.css"

type Mode = "hover" | "visible" | "bubble" | "keyboard"

interface Pending {
  readonly id: string
  readonly text: string
}

const START: readonly Pending[] = [
  { id: "m2", text: "on fera un proto pour la gueule du détails au hover quand même" },
  {
    id: "m3",
    text: "et garde le Send now à droite, je veux pouvoir envoyer sans attendre la fin du test e2e qui tourne",
  },
]

// The server's round trip to Claude Code, so the pending state is visible.
const WITHDRAW_MS = 350

function Transcript() {
  return (
    <div className="pt-transcript">
      <div className="pt-bubble pt-bubble--sent">
        ce serait bien de pouvoir éditer tant que c'est pas envoyé
      </div>
      <p className="pt-prose">
        Je regarde comment les messages en attente partent vers l'agent, pour savoir si on peut
        encore les modifier avant qu'il les lise.
      </p>
      <div className="pt-tool">
        <Icon name="terminal" size={14} />
        <span className="pt-tool-name">Bash</span>
        <span className="pt-tool-detail">pnpm vp test run apps/server/src/rpc/session-steer.test.ts</span>
        <span className="pt-spinner" aria-hidden="true" />
      </div>
    </div>
  )
}

function Scene({ mode }: { mode: Mode }) {
  const [pending, setPending] = useState(START)
  const [withdrawing, setWithdrawing] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const field = useRef<HTMLTextAreaElement>(null)

  const withdraw = (id: string) => {
    if (withdrawing !== null) return
    setWithdrawing(id)
    window.setTimeout(() => {
      const message = pending.find((m) => m.id === id)
      setPending((all) => all.filter((m) => m.id !== id))
      setWithdrawing(null)
      if (!message) return
      setDraft((current) => (current.trim() === "" ? message.text : `${current}\n\n${message.text}`))
      requestAnimationFrame(() => {
        const el = field.current
        if (!el) return
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
      })
    }, WITHDRAW_MS)
  }

  const onFieldKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mode !== "keyboard" || event.key !== "ArrowUp" || draft !== "") return
    const last = pending.at(-1)
    if (!last) return
    event.preventDefault()
    withdraw(last.id)
  }

  const send = () => {
    if (draft.trim() === "") return
    setPending((all) => [...all, { id: crypto.randomUUID(), text: draft.trim() }])
    setDraft("")
  }

  const reset = () => {
    setPending(START)
    setDraft("")
  }

  const count = pending.length
  return (
    <div className="pt-window">
      <div className="pt-column">
        <Transcript />
        <div className="iv-composer pt-composer">
          {count > 0 && (
            <div className="iv-composer__sheets">
              <ActionSheet
                icon="clock"
                title={count === 1 ? "Sent to the agent" : `${count} messages sent to the agent`}
                note={
                  mode === "keyboard"
                    ? `Read once the agent's current tool call or turn ends. ↑ in the empty field edits the last one.`
                    : `Read once the agent's current tool call or turn ends. Stop puts ${count === 1 ? "it" : "them"} back here.`
                }
                actions={
                  <Tooltip content="Stops this turn and sends your messages ⌘⌥↵">
                    <Button variant="ghost" size="sm">
                      Send now
                    </Button>
                  </Tooltip>
                }
              >
                <ul className="pt-list">
                  {pending.map((message) => (
                    <PendingRow
                      key={message.id}
                      mode={mode}
                      message={message}
                      busy={withdrawing === message.id}
                      last={message.id === pending.at(-1)?.id}
                      onEdit={() => withdraw(message.id)}
                    />
                  ))}
                </ul>
              </ActionSheet>
            </div>
          )}
          <div className="pt-field">
            <textarea
              ref={field}
              className="pt-textarea"
              placeholder="Ask the agent, paste an image, /skills, @files"
              value={draft}
              rows={2}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault()
                  send()
                  return
                }
                onFieldKey(event)
              }}
            />
            <div className="pt-field-foot">
              <span className="pt-options">
                Opus 5.5 · Medium · Auto <Icon name="chevron-down" size={12} />
              </span>
              {draft.trim() === "" ? (
                <IconButton icon="stop" label="Interrupt" variant="secondary" />
              ) : (
                <IconButton icon="send" label="Send" variant="primary" onClick={send} />
              )}
            </div>
          </div>
          <div className="iv-composer__statusline">
            <span>Worktree · feat/493-edit-a-message</span>
            <button type="button" className="pt-reset" onClick={reset}>
              Reset demo
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function PendingRow({
  mode,
  message,
  busy,
  last,
  onEdit,
}: {
  mode: Mode
  message: Pending
  busy: boolean
  last: boolean
  onEdit: () => void
}) {
  const text = <span className="pt-pending-text">{message.text}</span>

  if (mode === "bubble") {
    return (
      <li>
        <Tooltip content="Edit">
          <button
            type="button"
            className="pt-pending pt-pending--button"
            data-busy={busy || undefined}
            aria-label={`Edit "${message.text}"`}
            onClick={onEdit}
          >
            {text}
            <span className="pt-bubble-edit" aria-hidden="true">
              <Icon name="pencil" size={14} />
              Edit
            </span>
          </button>
        </Tooltip>
      </li>
    )
  }

  if (mode === "visible") {
    return (
      <li className="pt-row">
        <div className="pt-pending" data-busy={busy || undefined}>
          {text}
        </div>
        <Button variant="ghost" size="sm" icon="pencil" onClick={onEdit} disabled={busy}>
          Edit
        </Button>
      </li>
    )
  }

  return (
    <li>
      <div className="pt-pending pt-pending--hover" data-busy={busy || undefined}>
        {text}
        {mode === "keyboard" && last && (
          <kbd className="pt-kbd" aria-hidden="true">
            ↑
          </kbd>
        )}
        <span className="pt-hover-action">
          <IconButton
            icon="pencil"
            label="Edit"
            tooltip={mode === "keyboard" && last ? "Edit ↑" : "Edit"}
            size="sm"
            onClick={onEdit}
            disabled={busy}
          />
        </span>
      </div>
    </li>
  )
}

export const VARIANTS: ReadonlyArray<{ readonly name: string; readonly render: ComponentType }> = [
  { name: "Hover", render: () => <Scene mode="hover" /> },
  { name: "Visible", render: () => <Scene mode="visible" /> },
  { name: "Whole bubble", render: () => <Scene mode="bubble" /> },
  { name: "Keyboard", render: () => <Scene mode="keyboard" /> },
]
