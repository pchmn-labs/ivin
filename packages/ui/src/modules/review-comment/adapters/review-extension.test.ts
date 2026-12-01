import { EditorSelection, EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"
import { selectedRows } from "./review-extension.ts"

const doc = "zero\none\ntwo\nthree"
const at = (anchor: number, head = anchor) =>
  EditorState.create({ doc, selection: EditorSelection.single(anchor, head) })
const lineStart = (row: number) => at(0).doc.line(row + 1).from

describe("selectedRows", () => {
  it("covers the caret's row when nothing is selected", () => {
    expect(selectedRows(at(lineStart(2) + 1))).toEqual({ from: 2, to: 2 })
  })

  it("covers every row a selection touches, in either direction", () => {
    expect(selectedRows(at(lineStart(1) + 1, lineStart(2) + 2))).toEqual({ from: 1, to: 2 })
    expect(selectedRows(at(lineStart(2) + 2, lineStart(1) + 1))).toEqual({ from: 1, to: 2 })
  })

  it("leaves out the row a selection ends at the start of", () => {
    expect(selectedRows(at(lineStart(1), lineStart(3)))).toEqual({ from: 1, to: 2 })
  })

  it("keeps a row whose line is empty when the caret is on it", () => {
    const empty = EditorState.create({ doc: "a\n\nb", selection: { anchor: 2 } })
    expect(selectedRows(empty)).toEqual({ from: 1, to: 1 })
  })
})
