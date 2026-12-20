import {
  copyLineDown,
  copyLineUp,
  defaultKeymap,
  deleteLine,
  history,
  historyKeymap,
  indentLess,
  indentMore,
  indentWithTab,
  moveLineDown,
  moveLineUp,
  toggleBlockComment,
  toggleComment,
} from "@codemirror/commands"
import { bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language"
import {
  gotoLine,
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
  selectNextOccurrence,
  selectSelectionMatches,
} from "@codemirror/search"
import {
  Annotation,
  Compartment,
  EditorSelection,
  EditorState,
  type Extension,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state"
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  type Command,
  keymap,
  lineNumbers,
} from "@codemirror/view"
import { useEffect, useRef } from "react"
import { type DiffLayout, diffExtensions } from "./diff.ts"
import { highlightStyle } from "./highlight-style.ts"
import { languageNameOf } from "./language-name.ts"
import { loadLanguage } from "./languages.ts"
import "./code-view.css"

// Prose keeps a paragraph on one line, so only Markdown wraps; code keeps its layout.
const wrappingOf = (fileName: string) =>
  languageNameOf(fileName) === "markdown" ? EditorView.lineWrapping : []

// Like VS Code, a file is written back with the line break most of its lines end with.
const lineBreakOf = (text: string) => {
  const crlf = text.match(/\r\n/g)?.length ?? 0
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf
  return crlf > lf ? "\r\n" : "\n"
}

const textOf = (state: EditorState, lineBreak: string) =>
  state.doc.sliceString(0, state.doc.length, lineBreak)

// Only the range that differs, so the cursor and the scroll stay where they are; both texts use "\n".
const changedRange = (from: string, to: string) => {
  let start = 0
  const shortest = Math.min(from.length, to.length)
  while (start < shortest && from[start] === to[start]) start++
  let end = 0
  while (end < shortest - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end++
  return { from: start, to: from.length - end, insert: to.slice(start, to.length - end) }
}

const SCROLL_REPORT_MS = 150

const noExtensions: Extension = []

const replacedText = Annotation.define<true>()

export const editingCommands: Readonly<Record<string, Command>> = {
  "editor.toggleComment": toggleComment,
  "editor.toggleBlockComment": toggleBlockComment,
  "editor.moveLineUp": moveLineUp,
  "editor.moveLineDown": moveLineDown,
  "editor.copyLineUp": copyLineUp,
  "editor.copyLineDown": copyLineDown,
  "editor.deleteLine": deleteLine,
  "editor.selectNextOccurrence": selectNextOccurrence,
  "editor.selectAllOccurrences": selectSelectionMatches,
  "editor.gotoLine": gotoLine,
  "editor.find": openSearchPanel,
  "editor.indentMore": indentMore,
  "editor.indentLess": indentLess,
}

const commandRuns = new Set(Object.values(editingCommands))

// These keys are keybindings, run by an extension the editable view's owner passes in `extensions`.
const fixedKeys = [...defaultKeymap, ...searchKeymap].filter(
  ({ run }) => run === undefined || !commandRuns.has(run),
)

const editing = (onChange: () => void): Extension => [
  history(),
  indentOnInput(),
  bracketMatching(),
  highlightSelectionMatches(),
  search({ top: true }),
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of((event) => event.altKey),
  keymap.of([
    ...fixedKeys,
    ...historyKeymap,
    indentWithTab,
    // An Escape the editor has no use for would reach the window and stop the agent.
    { key: "Escape", run: () => true },
  ]),
  EditorView.updateListener.of((update) => {
    const edited = update.transactions.some(
      (transaction) => transaction.docChanged && !transaction.annotation(replacedText),
    )
    if (edited) onChange()
  }),
]

export interface ShownLines {
  readonly start: number
  readonly end: number
  // A new value shows the lines again, even the same ones.
  readonly request: number
  // Selects this part of the `start` line, in characters from its start, instead of the lines.
  readonly match?: { readonly start: number; readonly end: number }
}

const showRange = StateEffect.define<{
  firstLine: number
  lastLine: number
  match: { from: number; to: number } | null
}>()

// Stays visible while the editor is unfocused, which a selection does not; the next selection change clears it.
const shownRange = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    for (const effect of transaction.effects) {
      if (!effect.is(showRange)) continue
      const { doc } = transaction.state
      const { firstLine, lastLine, match } = effect.value
      const lines = Array.from({ length: lastLine - firstLine + 1 }, (_, index) =>
        Decoration.line({ class: "iv-shown-line" }).range(doc.line(firstLine + index).from),
      )
      const marks =
        match === null
          ? []
          : [Decoration.mark({ class: "iv-shown-match" }).range(match.from, match.to)]
      return Decoration.set([...lines, ...marks], true)
    }
    if (transaction.selection) return Decoration.none
    return transaction.docChanged ? decorations.map(transaction.changes) : decorations
  },
  provide: (field) => EditorView.decorations.from(field),
})

const showLines = (editor: EditorView, { start, end, match }: ShownLines) => {
  const { doc } = editor.state
  const first = doc.line(Math.min(Math.max(start, 1), doc.lines))
  const last = doc.line(Math.min(Math.max(end, 1), doc.lines))
  const from = match === undefined ? first.from : Math.min(first.from + match.start, first.to)
  const to = match === undefined ? last.to : Math.min(first.from + match.end, first.to)
  editor.dispatch({
    selection: EditorSelection.range(from, to),
    effects: [
      EditorView.scrollIntoView(from, { y: "center" }),
      showRange.of({
        firstLine: first.number,
        lastLine: last.number,
        match: match === undefined || to <= from ? null : { from, to },
      }),
    ],
  })
}

export type CodeScroll = StateEffect<unknown>

export interface CodeViewProps {
  readonly text: string
  // Picks the language, and names the view for assistive technology.
  readonly fileName: string
  // Where the view opens scrolled to, as `onScroll` last reported it.
  readonly scroll?: CodeScroll
  readonly onScroll?: (scroll: CodeScroll) => void
  // Scrolled to and selected, in place of `scroll`.
  readonly shownLines?: ShownLines
  // Makes the text editable, and receives it after each edit.
  readonly onChange?: (text: string) => void
  readonly extensions?: Extension
  // Shows `text` as a diff: each side's line numbers, the added and deleted lines, the hunks.
  readonly diff?: DiffLayout
  // Grows with its lines instead of scrolling by itself, for a view that sits in a longer page.
  readonly autoHeight?: boolean
  readonly "data-testid"?: string
}

const gutterOf = (diff: DiffLayout | undefined): Extension =>
  diff === undefined ? [lineNumbers(), highlightActiveLineGutter()] : diffExtensions(diff)

export function CodeView({
  text,
  fileName,
  scroll,
  onScroll,
  shownLines,
  onChange,
  extensions = noExtensions,
  diff,
  autoHeight,
  "data-testid": testId,
}: CodeViewProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const language = useRef(new Compartment())
  const wrapping = useRef(new Compartment())
  const added = useRef(new Compartment())
  const gutters = useRef(new Compartment())
  const shownDiff = useRef(diff)
  const lineBreak = useRef(lineBreakOf(text))
  const emitted = useRef<string | null>(null)
  const latestOnScroll = useRef(onScroll)
  const latestOnChange = useRef(onChange)
  useEffect(() => {
    latestOnScroll.current = onScroll
    latestOnChange.current = onChange
  })
  const editable = onChange !== undefined

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: text,
        extensions: [
          gutters.current.of(gutterOf(diff)),
          highlightSpecialChars(),
          drawSelection(),
          highlightActiveLine(),
          shownRange,
          syntaxHighlighting(highlightStyle),
          editable
            ? editing(() => {
                emitted.current = textOf(editor.state, lineBreak.current)
                latestOnChange.current?.(emitted.current)
              })
            : EditorState.readOnly.of(true),
          EditorView.contentAttributes.of({ "aria-label": fileName }),
          language.current.of([]),
          wrapping.current.of(wrappingOf(fileName)),
          added.current.of(extensions),
        ],
      }),
      ...(shownLines === undefined && scroll && { scrollTo: scroll }),
    })
    view.current = editor
    let scrollTimer: ReturnType<typeof setTimeout> | undefined
    let lastScroll: CodeScroll | undefined
    const reportScroll = () => {
      scrollTimer = undefined
      if (lastScroll !== undefined) latestOnScroll.current?.(lastScroll)
    }
    const scrolled = () => {
      // Read now: once the view is hidden, the snapshot would say it is at the top.
      lastScroll = editor.scrollSnapshot()
      scrollTimer ??= setTimeout(reportScroll, SCROLL_REPORT_MS)
    }
    editor.scrollDOM.addEventListener("scroll", scrolled, { passive: true })
    return () => {
      editor.scrollDOM.removeEventListener("scroll", scrolled)
      if (scrollTimer !== undefined) {
        clearTimeout(scrollTimer)
        reportScroll()
      }
      editor.destroy()
      view.current = null
    }
    // The text and the language follow in the effects below, without a new view.
  }, [])

  useEffect(() => {
    const editor = view.current!
    // A diff's decorations are built for its text, so both change in one transaction.
    const newDiff = diff !== shownDiff.current
    shownDiff.current = diff
    if (!newDiff && text === emitted.current) return
    emitted.current = null
    lineBreak.current = lineBreakOf(text)
    const current = textOf(editor.state, lineBreak.current)
    // An edit the view reported comes back as `text`; only another text replaces the document.
    if (current !== text || newDiff) {
      editor.dispatch({
        ...(current !== text && {
          changes: changedRange(editor.state.doc.toString(), text.replace(/\r\n/g, "\n")),
        }),
        ...(newDiff && { effects: gutters.current.reconfigure(gutterOf(diff)) }),
        annotations: [replacedText.of(true), Transaction.addToHistory.of(false)],
      })
    }
  }, [text, diff])

  useEffect(() => {
    view.current!.dispatch({ effects: added.current.reconfigure(extensions) })
  }, [extensions])

  useEffect(() => {
    if (shownLines) showLines(view.current!, shownLines)
  }, [shownLines?.request])

  useEffect(() => {
    view.current!.dispatch({ effects: wrapping.current.reconfigure(wrappingOf(fileName)) })
    const name = languageNameOf(fileName)
    if (name === null) return
    let cancelled = false
    void loadLanguage[name]().then((extension) => {
      if (!cancelled) view.current?.dispatch({ effects: language.current.reconfigure(extension) })
    })
    return () => {
      cancelled = true
      view.current?.dispatch({ effects: language.current.reconfigure([]) })
    }
  }, [fileName])

  return (
    <div
      ref={host}
      className={autoHeight ? "iv-code-view iv-code-view--auto" : "iv-code-view"}
      data-testid={testId}
      data-keybinding-area={editable ? "editor" : undefined}
    />
  )
}
