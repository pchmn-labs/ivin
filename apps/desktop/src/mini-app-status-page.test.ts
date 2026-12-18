import { expect, test } from "vitest"
import { statusOf, statusPageHtml } from "./mini-app-status-page.ts"

test("a mini-app's name and line show as text, and a colour cannot end the style sheet", () => {
  const html = statusPageHtml(
    statusOf({
      name: "<script>alert(1)</script>",
      letter: "<",
      line: 'Exited with "code 1" & stopped',
      tone: "danger",
      colors: { background: "red}</style><script>alert(1)</script>", text: "rgb(1, 2, 3)" },
      font: "x}</style>",
    }),
  )
  expect(html).not.toContain("<script>")
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;")
  expect(html).toContain("Exited with &quot;code 1&quot; &amp; stopped")
  expect(html).toContain("background:#0b110e")
  expect(html).toContain("color:rgb(1, 2, 3)")
  expect(html).toContain("system-ui, sans-serif")
})
