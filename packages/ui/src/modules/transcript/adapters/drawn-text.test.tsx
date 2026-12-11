import { afterEach, expect, test } from "vitest"
import { lineBoxes } from "../rules/highlight-lines.ts"
import { drawnRange, drawnText, textRects } from "./drawn-text.ts"

afterEach(() => document.body.replaceChildren())

test("a range across paragraphs and a list is measured by its lines of text, not by the blocks it holds whole", () => {
  const root = document.createElement("div")
  root.style.cssText = "width: 300px; font: 14px/24px sans-serif"
  root.innerHTML = `<p>First paragraph, long enough to wrap onto a second line here.</p>
<ul><li><strong>Bold</strong> item, long enough to wrap onto a second line as well.</li></ul>
<p>Last.</p>`
  document.body.append(root)
  const range = drawnRange(root, 0, drawnText(root).length)!

  const lines = lineBoxes(textRects(root, range))
  const rootRight = root.getBoundingClientRect().right

  expect(textRects(root, range).every((rect) => rect.height < 24)).toBe(true)
  for (const [at, box] of lines.slice(1).entries())
    expect(box.top - lines[at]!.top).toBeGreaterThanOrEqual(24)
  expect(lines.every((box) => box.left + box.width < rootRight)).toBe(true)
})
