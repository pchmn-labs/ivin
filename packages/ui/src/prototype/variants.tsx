import { type ReactNode, useState } from "react"
import caretDown from "@phosphor-icons/core/assets/regular/caret-down.svg?raw"
import chatText from "@phosphor-icons/core/assets/regular/chat-text.svg?raw"

function Glyph({ svg, className }: { svg: string; className?: string }) {
  return <span className={`pt-glyph ${className ?? ""}`} dangerouslySetInnerHTML={{ __html: svg }} />
}

type Kind = "ctx" | "add" | "del"
type Line = { kind: Kind; text: string; old?: number; new?: number }
type DiffFile = { path: string; lines: Line[] }
type Draft = {
  id: number
  file: string
  from: number
  to: number
  text: string
  quote: string[]
  outdated?: boolean
}
type Range = { file: string; from: number; to: number }

const L = (kind: Kind, text: string, o?: number, n?: number): Line => ({
  kind,
  text,
  ...(o !== undefined && { old: o }),
  ...(n !== undefined && { new: n }),
})

const FILES: DiffFile[] = [
  {
    path: "apps/server/src/session/retry-policy.ts",
    lines: [
      L("ctx", "export function retryDelay(attempt: number): number {", 12, 12),
      L("del", "  return 1000 * attempt", 13),
      L("add", "  const base = Math.min(30_000, 500 * 2 ** attempt)", undefined, 13),
      L("add", "  return base + Math.floor(Math.random() * 250)", undefined, 14),
      L("ctx", "}", 14, 15),
      L("ctx", "", 15, 16),
      L("ctx", "export function shouldRetry(error: unknown): boolean {", 16, 17),
      L("add", "  if (isAbort(error)) return false", undefined, 18),
      L("ctx", "  return error instanceof NetworkError", 17, 19),
      L("ctx", "}", 18, 20),
    ],
  },
  {
    path: "packages/ui/src/modules/session/ui/session-row.tsx",
    lines: [
      L("ctx", "export function SessionRow({ session }: Props) {", 40, 40),
      L("del", '  const label = session.title ?? "Untitled"', 41),
      L("add", "  const label = session.title ?? session.firstPrompt", undefined, 41),
      L("ctx", "  return (", 42, 42),
      L("del", "    <Row title={label} />", 43),
      L("add", "    <Row title={label} muted={session.archived} />", undefined, 43),
      L("ctx", "  )", 44, 44),
      L("ctx", "}", 45, 45),
    ],
  },
  {
    path: "docs/architecture/session.md",
    lines: [
      L("ctx", "## Retrying", 88, 88),
      L("del", "A failed call is retried every second, up to five times.", 89),
      L("add", "A failed call is retried with a growing, jittered delay, up to five times.", undefined, 89),
    ],
  },
]

const isIn = (r: Range | null, file: string, i: number) =>
  r !== null && r.file === file && i >= r.from && i <= r.to

const SEED: Draft[] = [
  {
    id: 1,
    file: FILES[0]!.path,
    from: 2,
    to: 3,
    text: "Cap the jitter so the total never passes the 30 s ceiling.",
    quote: ["+  const base = Math.min(30_000, 500 * 2 ** attempt)", "+  return base + Math.floor(Math.random() * 250)"],
  },
  {
    id: 2,
    file: FILES[1]!.path,
    from: 1,
    to: 1,
    text: "firstPrompt can be very long, truncate it here.",
    quote: ["+  const label = session.title ?? session.firstPrompt"],
    outdated: true,
  },
]

const lineLabel = (d: { from: number; to: number; file: string }) => {
  const f = FILES.find((x) => x.path === d.file)!
  const a = f.lines[d.from]!
  const b = f.lines[d.to]!
  const n = (l: Line) => l.new ?? l.old
  return d.from === d.to ? `line ${n(a)}` : `lines ${n(a)}–${n(b)}`
}

const base = (p: string) => p.split("/").pop()!

function useReview() {
  const [drafts, setDrafts] = useState<Draft[]>(SEED)
  const [composer, setComposer] = useState<Range | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const [sent, setSent] = useState(false)
  const quoteOf = (r: Range) =>
    FILES.find((f) => f.path === r.file)!
      .lines.slice(r.from, r.to + 1)
      .map((l) => `${l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}${l.text}`)
  return {
    drafts,
    composer,
    editing,
    sent,
    open: (r: Range) => {
      setEditing(null)
      setComposer(r)
    },
    edit: (id: number) => {
      setComposer(null)
      setEditing(id)
    },
    close: () => {
      setComposer(null)
      setEditing(null)
    },
    save: (text: string, id?: number) => {
      if (id !== undefined) setDrafts((d) => d.map((x) => (x.id === id ? { ...x, text } : x)))
      else if (composer)
        setDrafts((d) => [...d, { id: Date.now(), ...composer, text, quote: quoteOf(composer) }])
      setComposer(null)
      setEditing(null)
    },
    remove: (id: number) => setDrafts((d) => d.filter((x) => x.id !== id)),
    send: () => {
      setDrafts([])
      setSent(true)
      setTimeout(() => setSent(false), 2500)
    },
  }
}
type Review = ReturnType<typeof useReview>

function Editor({
  initial = "",
  quote,
  label,
  onSave,
  onCancel,
}: {
  initial?: string
  quote?: string[]
  label: string
  onSave: (t: string) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initial)
  return (
    <div className="pt-editor">
      <div className="pt-editor-label">{label}</div>
      {quote && (
        <pre className="pt-quote">
          {quote.map((q, i) => (
            <div key={i}>{q}</div>
          ))}
        </pre>
      )}
      <textarea
        autoFocus
        value={text}
        placeholder="Tell the agent what to change"
        onChange={(e) => setText(e.target.value)}
        rows={2}
      />
      <div className="pt-row-end">
        <button className="pt-btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="pt-btn pt-btn--primary"
          disabled={text.trim() === ""}
          onClick={() => onSave(text.trim())}
        >
          {initial ? "Save" : "Add to review"}
        </button>
      </div>
    </div>
  )
}

function Outdated() {
  return <span className="pt-badge">Outdated</span>
}

function DraftCard({ d, r, compact }: { d: Draft; r: Review; compact?: boolean }) {
  const [open, setOpen] = useState(!compact && !d.outdated)
  if (r.editing === d.id)
    return (
      <Editor
        initial={d.text}
        label={`${base(d.file)} · ${lineLabel(d)}`}
        onSave={(t) => r.save(t, d.id)}
        onCancel={r.close}
      />
    )
  if (!open)
    return (
      <button className="pt-chip" data-outdated={d.outdated || undefined} onClick={() => setOpen(true)}>
        <Glyph svg={chatText} className="pt-chip-icon" />
        <span className="pt-chip-text">{d.text}</span>
        <span className="pt-faint">{lineLabel(d)}</span>
        {d.outdated && <Outdated />}
      </button>
    )
  return (
    <div className="pt-draft" data-outdated={d.outdated || undefined}>
      <div className="pt-draft-head pt-draft-head--toggle" onClick={() => setOpen(false)}>
        <Glyph svg={caretDown} className="pt-faint" />
        <span className="pt-faint">Draft · {lineLabel(d)}</span>
        {d.outdated && <Outdated />}
        <span className="pt-spacer" />
        <button className="pt-link" onClick={(e) => { e.stopPropagation(); r.edit(d.id) }}>
          Edit
        </button>
        <button className="pt-link" onClick={(e) => { e.stopPropagation(); r.remove(d.id) }}>
          Delete
        </button>
      </div>
      {d.outdated && (
        <pre className="pt-quote">
          {d.quote.map((q, i) => (
            <div key={i}>{q}</div>
          ))}
        </pre>
      )}
      <p>{d.text}</p>
    </div>
  )
}

type Mode = "inline" | "markers" | "compact"

function Diff({
  r,
  mode,
  selection,
  setSelection,
}: {
  r: Review
  mode: Mode
  selection: Range | null
  setSelection: (s: Range | null) => void
}) {
  const [drag, setDrag] = useState<Range | null>(null)
  const editedDraft = r.drafts.find((d) => d.id === r.editing)
  const live = drag ?? selection
  const editing = (editedDraft ? { file: editedDraft.file, from: editedDraft.from, to: editedDraft.to } : null)
  const finish = () => {
    if (!drag) return
    if (mode === "markers") setSelection(drag)
    else r.open(drag)
    setDrag(null)
  }
  return (
    <div className="pt-diff" onMouseUp={finish} onMouseLeave={() => setDrag(null)}>
      {FILES.map((f) => {
        const fileDrafts = r.drafts.filter((d) => d.file === f.path)
        const add = f.lines.filter((l) => l.kind === "add").length
        const del = f.lines.filter((l) => l.kind === "del").length
        return (
          <section key={f.path} className="pt-file">
            <header className="pt-file-head">
              <span className="pt-path">{f.path}</span>
              <span className="pt-add">+{add}</span> <span className="pt-del">−{del}</span>
            </header>
            {mode !== "markers" &&
              fileDrafts
                .filter((d) => d.outdated)
                .map((d) => (
                  <div key={d.id} className="pt-pad">
                    <DraftCard d={d} r={r} />
                  </div>
                ))}
            {f.lines.map((l, i) => {
              const here = fileDrafts.filter((d) => !d.outdated && d.to === i)
              const marker = fileDrafts.filter((d) => !d.outdated && d.from <= i && d.to >= i)
              const selected = isIn(live, f.path, i)
              const composing = r.composer?.file === f.path && r.composer.to === i
              return (
                <div key={i}>
                  <div
                    className="pt-line"
                    data-kind={l.kind}
                    data-selected={selected || undefined}
                    data-commented={marker.length > 0 || isIn(editing, f.path, i) || undefined}
                    data-writing={(r.composer !== null && isIn(r.composer, f.path, i)) || undefined}
                    onMouseDown={(e) => {
                      if (e.button !== 0) return
                      const anchor =
                        e.shiftKey && selection?.file === f.path ? selection.from : i
                      setDrag({ file: f.path, from: Math.min(anchor, i), to: Math.max(anchor, i) })
                    }}
                    onMouseEnter={() =>
                      setDrag((d) =>
                        d && d.file === f.path
                          ? { ...d, from: Math.min(d.from, i), to: Math.max(d.to, i) }
                          : d,
                      )
                    }
                  >
                    <span className="pt-gutter">
                      {mode === "markers" && marker.length > 0 ? (
                        <span className="pt-dot" data-outdated={marker[0]!.outdated || undefined}>
                          {marker.length}
                        </span>
                      ) : (
                        <span className="pt-plus">+</span>
                      )}
                      <span className="pt-num">{l.old ?? ""}</span>
                      <span className="pt-num">{l.new ?? ""}</span>
                    </span>
                    <span className="pt-sign">
                      {l.kind === "add" ? "+" : l.kind === "del" ? "−" : ""}
                    </span>
                    <code className="pt-code">{l.text}</code>
                    {mode === "markers" && selection?.file === f.path && selection.to === i && !r.composer && (
                      <button
                        className="pt-float"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          r.open(selection)
                          setSelection(null)
                        }}
                      >
                        Comment
                      </button>
                    )}
                  </div>
                  {mode !== "markers" && composing && r.composer && (
                    <div className="pt-pad">
                      <Editor
                        label={`${base(f.path)} · ${lineLabel(r.composer)}`}
                        onSave={(t) => r.save(t)}
                        onCancel={r.close}
                      />
                    </div>
                  )}
                  {mode !== "markers" &&
                    here.map((d) => (
                      <div key={d.id} className="pt-pad">
                        <DraftCard d={d} r={r} compact={mode === "compact"} />
                      </div>
                    ))}
                </div>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}

function Panel({ children, tabExtra }: { children: ReactNode; tabExtra?: ReactNode }) {
  return (
    <div className="pt-window">
      <div className="pt-chat">
        <div className="pt-bubble">Make the retry delay grow, with some jitter.</div>
        <div className="pt-answer">Done. The delay now doubles each attempt, capped at 30 s.</div>
        <div className="pt-card-changed">
          <div className="pt-card-head">
            <span>Changed 3 files</span>
            <span className="pt-spacer" />
            <span className="pt-add">+7</span> <span className="pt-del">−3</span>
          </div>
          {FILES.map((f) => (
            <div key={f.path} className="pt-card-row">
              {base(f.path)} <span className="pt-faint">{f.path.split("/").slice(0, -1).join("/")}</span>
            </div>
          ))}
          <button className="pt-link pt-card-open">View all changes</button>
        </div>
      </div>
      <div className="pt-panel">
        <div className="pt-tabs">
          <span className="pt-tab">Changes</span>
          <span className="pt-tab" data-active>
            All changes
          </span>
          <span className="pt-spacer" />
          {tabExtra}
        </div>
        {children}
      </div>
    </div>
  )
}

function Toast({ r }: { r: Review }) {
  return r.sent ? <div className="pt-toast">Review sent to the agent</div> : null
}

function Inline() {
  const r = useReview()
  return (
    <Panel
      tabExtra={
        <button className="pt-btn pt-btn--primary" disabled={r.drafts.length === 0} onClick={r.send}>
          Send review{r.drafts.length > 0 && ` · ${r.drafts.length}`}
        </button>
      }
    >
      <Diff r={r} mode="inline" selection={null} setSelection={() => {}} />
      <Toast r={r} />
    </Panel>
  )
}

function Sheet({ r, selection }: { r: Review; selection: Range | null }) {
  const [open, setOpen] = useState(true)
  if (r.composer)
    return (
      <div className="pt-sheet">
        <Editor
          label={`${base(r.composer.file)} · ${lineLabel(r.composer)}`}
          quote={FILES.find((f) => f.path === r.composer!.file)!
            .lines.slice(r.composer.from, r.composer.to + 1)
            .map((l) => `${l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}${l.text}`)}
          onSave={(t) => r.save(t)}
          onCancel={r.close}
        />
      </div>
    )
  void selection
  return (
    <div className="pt-sheet">
      <div className="pt-sheet-head">
        <button className="pt-link" onClick={() => setOpen(!open)}>
          {open ? "▾" : "▸"} Review · {r.drafts.length} draft{r.drafts.length === 1 ? "" : "s"}
        </button>
        <span className="pt-spacer" />
        <button className="pt-btn pt-btn--primary" disabled={r.drafts.length === 0} onClick={r.send}>
          Send review
        </button>
      </div>
      {open && (
        <ul className="pt-sheet-list">
          {r.drafts.length === 0 && <li className="pt-faint">Click a line number to comment.</li>}
          {r.drafts.map((d) =>
            r.editing === d.id ? (
              <li key={d.id}>
                <Editor
                  initial={d.text}
                  label={`${base(d.file)} · ${lineLabel(d)}`}
                  onSave={(t) => r.save(t, d.id)}
                  onCancel={r.close}
                />
              </li>
            ) : (
              <li key={d.id} className="pt-sheet-row">
                <div className="pt-draft-head">
                  <span className="pt-faint">
                    {base(d.file)} · {lineLabel(d)}
                  </span>
                  {d.outdated && <Outdated />}
                  <span className="pt-spacer" />
                  <button className="pt-link" onClick={() => r.edit(d.id)}>
                    Edit
                  </button>
                  <button className="pt-link" onClick={() => r.remove(d.id)}>
                    Delete
                  </button>
                </div>
                <p>{d.text}</p>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}

function Markers() {
  const r = useReview()
  const [selection, setSelection] = useState<Range | null>(null)
  return (
    <Panel>
      <Diff r={r} mode="markers" selection={selection} setSelection={setSelection} />
      <Sheet r={r} selection={selection} />
      <Toast r={r} />
    </Panel>
  )
}

function Compact() {
  const r = useReview()
  const outdated = r.drafts.filter((d) => d.outdated)
  return (
    <Panel>
      <div className="pt-strip">
        <span>
          {r.drafts.length} draft{r.drafts.length === 1 ? "" : "s"}
        </span>
        {outdated.length > 0 && (
          <span className="pt-badge">{outdated.length} outdated</span>
        )}
        <span className="pt-spacer" />
        <button className="pt-btn" disabled={r.drafts.length === 0} onClick={() => r.drafts.forEach((d) => r.remove(d.id))}>
          Discard all
        </button>
        <button className="pt-btn pt-btn--primary" disabled={r.drafts.length === 0} onClick={r.send}>
          Send review
        </button>
      </div>
      <Diff r={r} mode="compact" selection={null} setSelection={() => {}} />
      <Toast r={r} />
    </Panel>
  )
}

export const VARIANTS = [
  { name: "Inline cards", render: Inline },
  { name: "Markers and sheet", render: Markers },
  { name: "Collapsed and strip", render: Compact },
]
