// PROTOTYPE for #943, throwaway. Each agent's variables, in a table; a click on one edits it. Folded hides the list behind its row, which is one button.
import { Button, ErrorMessage, Icon, IconButton, TextField } from "@ivin/kit"
import { useEffect, useRef, useState } from "react"
import { Text } from "../src/core/components/text/text.tsx"
import { REFUSED, SECRETS, nameProblem, retry, save, shownCase, useFailed, useVariables, type Agent, type Variable } from "./store.ts"
import type { Variant } from "./variants.ts"

function Editor({ variable, others, tried, focus, onSave, onCancel }: {
  variable: Variable
  others: ReadonlyArray<string>
  tried: boolean
  focus: "name" | "value"
  onSave: (variable: Variable) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(variable)
  const [asked, setAsked] = useState(tried)
  const line = useRef<HTMLDivElement>(null)
  useEffect(() => {
    line.current?.querySelectorAll("input")[focus === "name" ? 0 : 1]?.focus()
  }, [focus])
  const problem = nameProblem(draft.name, others)
  const done = () => {
    setAsked(true)
    if (problem === null) onSave(draft)
    else line.current?.querySelector("input")?.focus()
  }
  const keys = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault()
      done()
    }
    if (event.key === "Escape") {
      event.stopPropagation()
      onCancel()
    }
  }
  return (
    <>
      <div className="env-line" ref={line}>
        <TextField label="Name" className="env-mono" spellCheck={false} placeholder="NAME" value={draft.name} aria-invalid={asked && problem !== null}
          onChange={(event) => setDraft({ ...draft, name: event.target.value.trim() })} onKeyDown={keys} />
        <TextField label="Value" className="env-mono" spellCheck={false} placeholder="Value" value={draft.value}
          onChange={(event) => setDraft({ ...draft, value: event.target.value })} onKeyDown={keys} />
        <span className="env-end"><Button size="sm" variant="primary" onClick={done}>Done</Button></span>
      </div>
      {asked && problem !== null && <div className="env-problem"><ErrorMessage message={problem} /></div>}
    </>
  )
}

export function VariableList({ agent, layout }: { agent: Agent; layout: Variant }) {
  const variables = useVariables(agent)
  const failed = useFailed(agent)
  const [editing, setEditing] = useState<{ index: number; focus: "name" | "value"; tried?: boolean } | null>(
    agent === "claude" && shownCase === "refused" ? { index: variables.length, focus: "name", tried: true } : null,
  )
  const folds = layout === "Folded"
  const [open, setOpen] = useState(!folds || (agent === "claude" && ["many", "refused", "failed"].includes(shownCase)))
  const root = useRef<HTMLDivElement>(null)
  const after = (index: number) => {
    setEditing(null)
    requestAnimationFrame(() => {
      const cells = root.current?.querySelectorAll<HTMLElement>(".env-cell[data-first]") ?? []
      ;(cells[Math.min(index, cells.length - 1)] ?? root.current?.querySelector<HTMLElement>(".env-add button"))?.focus()
    })
  }
  const editor = (index: number, variable: Variable) => (
    <li key={`edit-${index}`} className="env-item" data-editing="">
      <Editor variable={variable} others={variables.filter((_, at) => at !== index).map(({ name }) => name)} tried={editing?.tried === true} focus={editing!.focus}
        onSave={(next) => {
          save(agent, index === variables.length ? [...variables, next] : variables.map((old, at) => (at === index ? next : old)))
          after(index)
        }}
        onCancel={() => after(index)} />
    </li>
  )
  const add = () => {
    setEditing({ index: variables.length, focus: "name" })
  }
  const adding = editing?.index === variables.length
  const count = variables.length === 0 ? "No env vars" : `${variables.length} env var${variables.length === 1 ? "" : "s"}`
  const title = <Text weight="medium">Environment variables</Text>
  return (
    <div className="env-fold" ref={root}>
      {folds ? (
        <button type="button" className="env-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {title}
          <span className="env-count">
            {!open && count}
            <span className="env-chevron" data-open={open || undefined}><Icon name="chevron-right" size={12} /></span>
          </span>
        </button>
      ) : title}
      {open && <div className="env-help"><Text size="sm" tone="muted">{SECRETS}</Text></div>}
      <div className="iv-settings-page__path"><Text size="xs" tone="faint" mono>{agent}.env</Text></div>
      {/* Hidden, not removed: folding keeps what is being typed. */}
        <div className="env-body" hidden={!open}>
          {(variables.length > 0 || adding) && (
            <ul className="env-list">
              {variables.map((variable, index) =>
                editing?.index === index ? editor(index, variable) : (
                  <li key={variable.name} className="env-item">
                    <div className="env-line">
                      <button type="button" data-first="" className="env-cell" aria-label={`Edit ${variable.name}`} onClick={() => setEditing({ index, focus: "name" })}><span>{variable.name}</span></button>
                      <button type="button" tabIndex={-1} aria-hidden="true" className="env-cell env-cell--value" onClick={() => setEditing({ index, focus: "value" })}><span>{variable.value || "Empty"}</span></button>
                      <span className="env-end env-remove">
                        <IconButton icon="x" size="sm" label={`Remove ${variable.name}`} onClick={() => { save(agent, variables.filter((_, at) => at !== index)); after(index) }} />
                      </span>
                    </div>
                  </li>
                ),
              )}
              {adding && editor(variables.length, shownCase === "refused" && editing?.tried ? REFUSED : { name: "", value: "" })}
            </ul>
          )}
          {failed && <div className="env-problem"><ErrorMessage message="The change was not saved." onRetry={retry} /></div>}
          <span className="env-add">
            <Button size="sm" variant="ghost" icon="plus" disabled={editing !== null} onClick={add}>Add a variable</Button>
          </span>
        </div>
    </div>
  )
}
