import { expect, test } from "vitest"
import { styleProblems } from "./plugin-style.ts"

const problems = (css: string) => styleProblems("src/style.css", css)

test("a stylesheet of lengths, layout and --iv- variables passes", () => {
  expect(
    problems(`
      .row {
        display: grid;
        grid-template-columns: 24px minmax(0, 1fr);
        gap: 6px;
        padding: 4px var(--iv-space-2);
        font-size: 12px;
        color: var(--iv-text-muted);
        border-bottom: 1px solid var(--iv-border);
        background: transparent;
        box-shadow: none;
        font-family: var(--iv-font-mono);
        --gap: 6px;
        &:hover { background: var(--iv-bg-hover); }
      }
    `),
  ).toEqual([])
})

test.each([
  [".a { color: #fff; }", "color holds a raw color"],
  [".a { background: rgb(0 0 0 / 50%); }", "background holds a raw color"],
  [".a { border: 1px solid red; }", "border holds a raw color"],
  [".a { --tint: oklch(70% 0.1 200); }", "--tint holds a raw color"],
  [".a { font-family: Inter, sans-serif; }", "font-family must come from"],
  [".a { font: 12px/1.4 system-ui; }", "font must come from"],
  [".a { box-shadow: 0 1px 2px var(--iv-border); }", "box-shadow must be"],
  ['@import "other.css";', "@import is not allowed"],
  [".a { mask: url(icon.svg); }", "url() is not allowed"],
])("%s is refused, saying %s", (css, message) => {
  expect(problems(css)).toEqual([expect.stringContaining(message)])
})

test("a problem names the file and the line it is on, comments counted", () => {
  expect(problems("/* a\n comment */\n.a {\n  color: blue;\n}")).toEqual([
    "src/style.css:4: color holds a raw color: use a --iv- variable.",
  ])
})
