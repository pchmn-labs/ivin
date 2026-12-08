import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { searchPattern } from "../../../modules/transcript/rules/text-references.ts"
import { ReferenceChip } from "../reference-chip/reference-chip.tsx"
import { Markdown, type MarkdownTextReferences } from "./markdown.tsx"

test("a code block's Copy button puts its code on the clipboard", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()
  await render(<Markdown text={"Run:\n\n```sh\npnpm install\npnpm dev\n```\n"} />)
  await page.getByText("pnpm install", { exact: false }).hover()
  await page.getByRole("button", { name: "Copy" }).click()
  await expect.element(page.getByRole("button", { name: "Copied" })).toBeVisible()
  expect(writeText).toHaveBeenCalledWith("pnpm install\npnpm dev\n")
})

test("a table keeps each word of a narrow column on one line", async () => {
  const long = "word ".repeat(80)
  await render(
    <div style={{ width: 600 }}>
      <Markdown
        text={`| # | Variant | Cost |\n|---|---|---|\n| 1 | \`list.test.ts\` | ${long} |\n`}
      />
    </div>,
  )
  const cell = page.getByRole("cell", { name: "list.test.ts" })
  await expect.element(cell).toBeVisible()
  const range = document.createRange()
  range.selectNodeContents(cell.element().querySelector("code")!.firstChild!)
  expect(range.getClientRects()).toHaveLength(1)
})

const issueReferences: MarkdownTextReferences = {
  patterns: [searchPattern(/#\d+/)!],
  component: ({ text }) => <mark>{text}</mark>,
}

test("a text reference is drawn by its component in text, never in code or a link", async () => {
  const { container } = await render(
    <Markdown
      text={"See **#45** and #7.\n\n`#8` [#9](https://x.dev)\n\n```\n#10\n```\n"}
      textReferences={issueReferences}
    />,
  )
  await expect.element(page.getByText("#45")).toBeVisible()
  expect([...container.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual([
    "#45",
    "#7",
  ])
})

test("a bare URL a text reference matches whole is drawn by its component, not a link with text of its own", async () => {
  const { container } = await render(
    <Markdown
      text={
        "See https://x.dev/issues/4 and www.x.dev/issues/5.\n\n[ticket](https://x.dev/issues/6) https://x.dev/issues/7/files `https://x.dev/issues/8`\n"
      }
      textReferences={{
        patterns: [searchPattern(/(?:https?:\/\/)?(?:www\.)?x\.dev\/issues\/\d+(?![\w/])/)!],
        component: ({ text }) => <mark>{text}</mark>,
      }}
    />,
  )
  await expect.element(page.getByText("https://x.dev/issues/4")).toBeVisible()
  expect([...container.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual([
    "https://x.dev/issues/4",
    "www.x.dev/issues/5",
  ])
  expect([...container.querySelectorAll("a")].map((link) => link.textContent)).toEqual([
    "ticket",
    "https://x.dev/issues/7/files",
  ])
})

test("a bare URL's component is given its link to draw until it knows better", async () => {
  await render(
    <Markdown
      text={"See https://x.dev/issues/4\n"}
      textReferences={{
        patterns: [searchPattern(/https:\/\/x\.dev\/issues\/\d+/)!],
        component: ({ fallback }) => fallback,
      }}
    />,
  )
  await expect
    .element(page.getByRole("link", { name: "https://x.dev/issues/4" }))
    .toHaveAttribute("href", "https://x.dev/issues/4")
})

test("a reference chip in a message keeps its state's colour, not the link colour", async () => {
  await render(
    <Markdown
      text="Merged in #535."
      textReferences={{
        ...issueReferences,
        component: ({ text }) => (
          <ReferenceChip
            icon="git-merge"
            tone="hue-3"
            label={`PR ${text}`}
            href="https://x.dev/535"
            card={{
              source: "acme/widgets · #535",
              state: "Merged",
              title: "t",
              excerpt: "",
              labels: [],
            }}
          />
        ),
      }}
    />,
  )
  const link = page.getByRole("link", { name: "PR #535" })
  await expect.element(link).toBeVisible()
  const chip = link.element()
  const probe = document.body.appendChild(document.createElement("span"))
  probe.style.color = "var(--iv-project-hue-3)"
  expect(getComputedStyle(chip).color).toBe(getComputedStyle(probe).color)
  probe.remove()
})
