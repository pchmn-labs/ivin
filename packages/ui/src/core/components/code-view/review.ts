import {
  type EditorState,
  type Extension,
  type Range,
  Prec,
  StateEffect,
  StateField,
} from "@codemirror/state"
import {
  Decoration,
  type DecorationSet,
  EditorView,
  gutter,
  GutterMarker,
  keymap,
  WidgetType,
} from "@codemirror/view"

// Rows of the diff document, 0-based and inclusive.
export interface ReviewRange {
  readonly from: number
  readonly to: number
}

export interface ReviewLayer {
  // The lines drafts are attached to.
  readonly commented: ReadonlyArray<ReviewRange>
  // The lines a comment is being written on.
  readonly writing: ReviewRange | null
  // Blocks shown under a row; the host fills each one with `onSlot`.
  readonly slots: ReadonlyArray<{ readonly key: string; readonly after: number }>
  readonly onSlot: (key: string, element: HTMLElement | null) => void
  readonly onComment: (range: ReviewRange) => void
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

const dragged = StateEffect.define<ReviewRange | null>()

const dragField = StateField.define<ReviewRange | null>({
  create: () => null,
  update: (value, transaction) => {
    for (const effect of transaction.effects) if (effect.is(dragged)) return effect.value
    return value
  },
})

const rowOf = (state: EditorState, pos: number) => state.doc.lineAt(pos).number - 1

const decorationsOf = (state: EditorState, layer: ReviewLayer, drag: ReviewRange | null) => {
  const ranges: Range<Decoration>[] = []
  const lines = state.doc.lines
  const mark = (range: ReviewRange, className: string) => {
    for (let row = range.from; row <= range.to && row < lines; row++)
      ranges.push(Decoration.line({ class: className }).range(state.doc.line(row + 1).from))
  }
  for (const range of layer.commented) mark(range, "iv-review-line--commented")
  if (layer.writing !== null) mark(layer.writing, "iv-review-line--writing")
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
  return [
    dragField,
    decorations,
    Prec.high(
      gutter({
        class: "iv-review-gutter",
        lineMarker: () => plus,
        // Keeps the column's width while its markers are not drawn yet.
        initialSpacer: () => plus,
        domEventHandlers: { mousedown: pickRows(layer) },
      }),
    ),
    keymap.of([
      {
        key: "Mod-Alt-m",
        run: (view) => {
          const { from, to } = view.state.selection.main
          layer.onComment({ from: rowOf(view.state, from), to: rowOf(view.state, to) })
          return true
        },
      },
    ]),
  ]
}
