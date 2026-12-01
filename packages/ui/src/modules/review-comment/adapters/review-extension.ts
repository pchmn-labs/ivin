import "../ui/review-gutter.css"
import type { RowRange } from "../rules/review-anchor.ts"
import {
  type EditorState,
  type Extension,
  type Range,
  RangeSet,
  Prec,
  StateEffect,
  StateField,
} from "@codemirror/state"
import {
  Decoration,
  type DecorationSet,
  EditorView,
  gutter,
  gutterLineClass,
  GutterMarker,
  ViewPlugin,
  WidgetType,
} from "@codemirror/view"

export interface ReviewLayer {
  readonly commented: ReadonlyArray<RowRange>
  readonly writing: RowRange | null
  // Blocks shown under a row; the host fills each one with `onSlot`.
  readonly slots: ReadonlyArray<{ readonly key: string; readonly after: number }>
  readonly onSlot: (key: string, element: HTMLElement | null) => void
  readonly onComment: (range: RowRange) => void
}

class Slot extends WidgetType {
  constructor(
    readonly key: string,
    readonly onSlot: ReviewLayer["onSlot"],
  ) {
    super()
  }
  override eq(other: Slot) {
    return other.key === this.key
  }
  override get estimatedHeight() {
    return 80
  }
  override toDOM() {
    const element = document.createElement("div")
    element.className = "iv-review-slot"
    this.onSlot(this.key, element)
    return element
  }
  override destroy() {
    this.onSlot(this.key, null)
  }
  override ignoreEvent() {
    return true
  }
}

class Plus extends GutterMarker {
  override toDOM() {
    const element = document.createElement("span")
    element.className = "iv-review-plus"
    element.textContent = "+"
    return element
  }
}
const plus = new Plus()

const dragged = StateEffect.define<RowRange | null>()

const dragField = StateField.define<RowRange | null>({
  create: () => null,
  update: (value, transaction) => {
    for (const effect of transaction.effects) if (effect.is(dragged)) return effect.value
    return value
  },
})

const rowOf = (state: EditorState, pos: number) => state.doc.lineAt(pos).number - 1

// The rows the main selection covers, or the caret's row.
export const selectedRows = (state: EditorState): RowRange => {
  const { from, to, empty } = state.selection.main
  // A selection that ends at the start of a row, as Shift+Down leaves it, leaves that row out.
  const last = !empty && state.doc.lineAt(to).from === to ? to - 1 : to
  return { from: rowOf(state, from), to: rowOf(state, last) }
}

export const placeCaret = (view: EditorView, pos: number) => {
  const at = Math.min(pos, view.state.doc.length)
  view.dispatch({
    selection: { anchor: at },
    effects: EditorView.scrollIntoView(at, { y: "center" }),
  })
  view.focus()
}

export const placeCaretOnRow = (view: EditorView, row: number) =>
  placeCaret(view, view.state.doc.line(Math.min(row + 1, view.state.doc.lines)).from)

// Kept in a view's extensions across reconfigurations, it reports the view once, then its end.
export const trackView = (onView: (view: EditorView | null) => void): Extension =>
  ViewPlugin.define((view) => {
    onView(view)
    return { destroy: () => onView(null) }
  })

const decorationsOf = (state: EditorState, layer: ReviewLayer, drag: RowRange | null) => {
  const ranges: Range<Decoration>[] = []
  const lines = state.doc.lines
  const mark = (range: RowRange, className: string) => {
    for (let row = range.from; row <= range.to && row < lines; row++)
      ranges.push(Decoration.line({ class: className }).range(state.doc.line(row + 1).from))
  }
  if (drag !== null) mark(drag, "iv-review-line--picked")
  for (const { key, after } of layer.slots)
    if (after < lines)
      ranges.push(
        Decoration.widget({ widget: new Slot(key, layer.onSlot), block: true, side: 1 }).range(
          state.doc.line(after + 1).to,
        ),
      )
  return Decoration.set(ranges, true)
}

class BarClass extends GutterMarker {
  constructor(override readonly elementClass: string) {
    super()
  }
}
const commentedBar = new BarClass("iv-review-bar--commented")
const writingBar = new BarClass("iv-review-bar--writing")

const barsOf = (state: EditorState, layer: ReviewLayer, drag: RowRange | null) => {
  const ranges: Range<GutterMarker>[] = []
  const mark = (range: RowRange, marker: GutterMarker) => {
    for (let row = range.from; row <= range.to && row < state.doc.lines; row++)
      ranges.push(marker.range(state.doc.line(row + 1).from))
  }
  for (const range of layer.commented) mark(range, commentedBar)
  if (drag !== null) mark(drag, writingBar)
  else if (layer.writing !== null) mark(layer.writing, writingBar)
  return RangeSet.of(ranges, true)
}

const rowAtY = (view: EditorView, clientY: number) =>
  rowOf(
    view.state,
    view.posAtCoords({ x: view.contentDOM.getBoundingClientRect().left + 1, y: clientY }, false),
  )

// A mouse press on a gutter's "+", dragged over more rows, comments on those rows.
const pickRows =
  (layer: ReviewLayer) => (view: EditorView, line: { from: number }, event: Event) => {
    const press = event as MouseEvent
    if (press.button !== 0) return false
    const anchor = rowOf(view.state, line.from)
    const rangeTo = (clientY: number) => {
      const row = rowAtY(view, clientY)
      return { from: Math.min(anchor, row), to: Math.max(anchor, row) }
    }
    const move = (moved: MouseEvent) =>
      view.dispatch({ effects: dragged.of(rangeTo(moved.clientY)) })
    const up = (released: MouseEvent) => {
      document.removeEventListener("mousemove", move)
      document.removeEventListener("mouseup", up)
      view.dispatch({ effects: dragged.of(null) })
      layer.onComment(rangeTo(released.clientY))
    }
    document.addEventListener("mousemove", move)
    document.addEventListener("mouseup", up)
    view.dispatch({ effects: dragged.of({ from: anchor, to: anchor }) })
    press.preventDefault()
    return true
  }

export const reviewExtensions = (layer: ReviewLayer): Extension => {
  const decorations = StateField.define<DecorationSet>({
    create: (state) => decorationsOf(state, layer, null),
    update: (value, transaction) => {
      const drag = transaction.state.field(dragField)
      const moved = transaction.effects.some((effect) => effect.is(dragged))
      return moved ? decorationsOf(transaction.state, layer, drag) : value.map(transaction.changes)
    },
    provide: (field) => EditorView.decorations.from(field),
  })
  const bars = StateField.define<RangeSet<GutterMarker>>({
    create: (state) => barsOf(state, layer, null),
    update: (value, transaction) =>
      transaction.effects.some((effect) => effect.is(dragged))
        ? barsOf(transaction.state, layer, transaction.state.field(dragField))
        : value.map(transaction.changes),
    provide: (field) => gutterLineClass.from(field),
  })
  return [
    dragField,
    decorations,
    bars,
    Prec.high(
      gutter({
        class: "iv-review-gutter",
        lineMarker: () => plus,
        // Keeps the column's width while its markers are not drawn yet.
        initialSpacer: () => plus,
        domEventHandlers: { mousedown: pickRows(layer) },
      }),
    ),
  ]
}
